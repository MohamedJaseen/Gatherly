import crypto from "node:crypto";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt, { JwtPayload } from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "@gatherly/database";
import Razorpay from "razorpay";
import swaggerUi from "swagger-ui-express";

type AuthRequest = Request & { user?: { id: string; role: "ATTENDEE" | "ORGANIZER" | "ADMIN" } };
type AppRole = "ATTENDEE" | "ORGANIZER" | "ADMIN";
const accessSecret = () => {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret || secret.length < 32) throw new Error("JWT_ACCESS_SECRET must be set to at least 32 characters");
  return secret;
};
const refreshSecret = () => {
  const secret = process.env.JWT_REFRESH_SECRET;
  if (!secret || secret.length < 32) throw new Error("JWT_REFRESH_SECRET must be set to at least 32 characters");
  return secret;
};
const asyncRoute = (fn: (req: AuthRequest, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req as AuthRequest, res)).catch(next);

function issueAccessToken(user: { id: string; role: string }) {
  return jwt.sign({ role: user.role }, accessSecret(), { subject: user.id, expiresIn: "15m" });
}

function setRefreshCookie(res: Response, token: string) {
  res.cookie("gatherly_refresh", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Authentication required" });
  try {
    const payload = jwt.verify(token, accessSecret()) as JwtPayload;
    if (typeof payload.sub !== "string" || !["ATTENDEE", "ORGANIZER", "ADMIN"].includes(String(payload.role))) {
      return res.status(401).json({ error: "Invalid access token" });
    }
    req.user = { id: payload.sub, role: payload.role as AppRole };
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired access token" });
  }
}

function requireRole(...roles: Array<"ATTENDEE" | "ORGANIZER" | "ADMIN">) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: "Insufficient permissions" });
    next();
  };
}

function getRazorpay() {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret) return null;
  return new Razorpay({ key_id, key_secret });
}

function verifyHmac(value: string, expected: string) {
  const actualBuffer = Buffer.from(value);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}

async function finalizePayment(paymentId: string, providerPaymentId: string, signature?: string, rawWebhook?: unknown) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { booking: { include: { items: true, tickets: true } } },
    });
    if (!payment) throw Object.assign(new Error("Payment not found"), { status: 404 });
    if (payment.status === "CAPTURED" && payment.booking.status === "CONFIRMED") return payment.booking;
    if (payment.status !== "CREATED" || payment.booking.status !== "PENDING") {
      throw Object.assign(new Error("Payment is not payable"), { status: 409 });
    }
    const claimed = await tx.booking.updateMany({
      where: { id: payment.bookingId, status: "PENDING", reservationEndsAt: { gt: new Date() } },
      data: { status: "CONFIRMED" },
    });
    if (claimed.count !== 1) {
      throw Object.assign(new Error("Booking reservation expired"), { status: 409 });
    }
    const paymentClaim = await tx.payment.updateMany({
      where: { id: payment.id, status: "CREATED" },
      data: { status: "CAPTURED", providerPaymentId, signature, rawWebhook: rawWebhook as object | undefined },
    });
    if (paymentClaim.count !== 1) throw Object.assign(new Error("Payment was already processed"), { status: 409 });
    for (const item of payment.booking.items) {
      const changed = await tx.ticketType.updateMany({
        where: { id: item.ticketTypeId, reserved: { gte: item.quantity } },
        data: { reserved: { decrement: item.quantity }, sold: { increment: item.quantity } },
      });
      if (changed.count !== 1) throw Object.assign(new Error("Ticket reservation is no longer available"), { status: 409 });
      for (let i = 0; i < item.quantity; i += 1) {
        await tx.ticket.create({
          data: { bookingId: payment.bookingId, ticketTypeId: item.ticketTypeId, code: crypto.randomBytes(24).toString("base64url") },
        });
      }
    }
    await tx.notification.create({
      data: { userId: payment.booking.userId, type: "BOOKING_CONFIRMED", title: "Booking confirmed", body: `Your booking ${payment.bookingId} is confirmed.` },
    });
    return tx.booking.findUniqueOrThrow({ where: { id: payment.bookingId } });
  });
}

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: process.env.WEB_URL ?? "http://localhost:3000", credentials: true }));
  app.use(cookieParser());
  app.use("/api/v1/payments/webhook", express.raw({ type: "application/json" }));
  app.use(express.json({ limit: "1mb" }));
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  const openApiSpec = {
    openapi: "3.0.3",
    info: { title: "Gatherly API", version: "1.0.0" },
    paths: {
      "/api/v1/auth/register": { post: { summary: "Register an attendee account" } },
      "/api/v1/auth/login": { post: { summary: "Sign in and receive access token" } },
      "/api/v1/events": { get: { summary: "Search published events" }, post: { summary: "Create an event (organizer)" } },
      "/api/v1/bookings": { post: { summary: "Reserve ticket inventory and create Razorpay order" } },
      "/api/v1/payments/verify": { post: { summary: "Verify Razorpay checkout signature" } },
    },
  };
  app.get("/api/v1/openapi.json", (_req, res) => res.json(openApiSpec));
  app.use("/api/v1/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.post("/api/v1/auth/register", asyncRoute(async (req, res) => {
    const input = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
      password: z.string().min(10).max(72),
    }).parse(req.body);
    const exists = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (exists) return res.status(409).json({ error: "An account with this email already exists" });
    const user = await prisma.user.create({
      data: { name: input.name, email: input.email, passwordHash: await bcrypt.hash(input.password, 12) },
      select: { id: true, name: true, email: true, role: true },
    });
    const refresh = jwt.sign({}, refreshSecret(), { subject: user.id, expiresIn: "30d" });
    await prisma.refreshToken.create({
      data: { tokenHash: crypto.createHash("sha256").update(refresh).digest("hex"), userId: user.id, expiresAt: new Date(Date.now() + 30 * 86400000) },
    });
    setRefreshCookie(res, refresh);
    res.status(201).json({ user, accessToken: issueAccessToken(user) });
  }));

  app.post("/api/v1/auth/login", asyncRoute(async (req, res) => {
    const input = z.object({ email: z.string().email().transform((value) => value.toLowerCase()), password: z.string().min(1) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) return res.status(401).json({ error: "Invalid email or password" });
    const refresh = jwt.sign({}, refreshSecret(), { subject: user.id, expiresIn: "30d" });
    await prisma.refreshToken.create({
      data: { tokenHash: crypto.createHash("sha256").update(refresh).digest("hex"), userId: user.id, expiresAt: new Date(Date.now() + 30 * 86400000) },
    });
    setRefreshCookie(res, refresh);
    res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role }, accessToken: issueAccessToken(user) });
  }));

  app.post("/api/v1/auth/refresh", asyncRoute(async (req, res) => {
    const token = req.cookies?.gatherly_refresh ?? req.headers["x-refresh-token"];
    if (typeof token !== "string") return res.status(401).json({ error: "Refresh token required" });
    let subject: string;
    try {
      const payload = jwt.verify(token, refreshSecret()) as JwtPayload;
      if (typeof payload.sub !== "string") throw new Error("Missing subject");
      subject = payload.sub;
    } catch {
      return res.status(401).json({ error: "Invalid or expired refresh token" });
    }
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const record = await prisma.refreshToken.findUnique({ where: { tokenHash }, include: { user: true } });
    if (!record || record.userId !== subject || record.revokedAt || record.expiresAt <= new Date()) {
      return res.status(401).json({ error: "Refresh token has been revoked or expired" });
    }
    const rotated = jwt.sign({}, refreshSecret(), { subject, expiresIn: "30d" });
    await prisma.$transaction([
      prisma.refreshToken.update({ where: { id: record.id }, data: { revokedAt: new Date() } }),
      prisma.refreshToken.create({
        data: { tokenHash: crypto.createHash("sha256").update(rotated).digest("hex"), userId: subject, expiresAt: new Date(Date.now() + 30 * 86400000) },
      }),
    ]);
    setRefreshCookie(res, rotated);
    res.json({ accessToken: issueAccessToken(record.user), user: { id: record.user.id, name: record.user.name, email: record.user.email, role: record.user.role } });
  }));

  app.post("/api/v1/auth/logout", asyncRoute(async (req, res) => {
    const token = req.cookies?.gatherly_refresh ?? req.headers["x-refresh-token"];
    if (typeof token === "string") {
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      await prisma.refreshToken.updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    res.clearCookie("gatherly_refresh", { path: "/api/v1/auth" });
    res.status(204).end();
  }));

  app.get("/api/v1/me", authenticate, asyncRoute(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { id: true, name: true, email: true, role: true, profile: true } });
    res.json({ user });
  }));

  app.get("/api/v1/categories", asyncRoute(async (_req, res) => {
    const categories = await prisma.eventCategory.findMany({ orderBy: { name: "asc" } });
    res.json({ categories });
  }));

  app.get("/api/v1/venues", asyncRoute(async (_req, res) => {
    const venues = await prisma.venue.findMany({ orderBy: [{ city: "asc" }, { name: "asc" }] });
    res.json({ venues });
  }));

  app.post("/api/v1/organizer/applications", authenticate, requireRole("ATTENDEE"), asyncRoute(async (req, res) => {
    const input = z.object({ organization: z.string().trim().min(2).max(150), description: z.string().trim().min(20).max(3000) }).parse(req.body);
    const prior = await prisma.organizerApplication.findUnique({ where: { userId: req.user!.id } });
    if (prior) return res.status(409).json({ error: "An organizer application already exists" });
    const application = await prisma.organizerApplication.create({ data: { userId: req.user!.id, ...input } });
    res.status(201).json({ application });
  }));

  app.get("/api/v1/admin/organizer-applications", authenticate, requireRole("ADMIN"), asyncRoute(async (_req, res) => {
    const applications = await prisma.organizerApplication.findMany({
      where: { status: "PENDING" }, include: { user: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: "asc" },
    });
    res.json({ applications });
  }));

  app.post("/api/v1/admin/organizer-applications/:id/decision", authenticate, requireRole("ADMIN"), asyncRoute(async (req, res) => {
    const input = z.object({ approved: z.boolean() }).parse(req.body);
    const application = await prisma.organizerApplication.findFirst({ where: { id: req.params.id, status: "PENDING" } });
    if (!application) return res.status(404).json({ error: "Pending application not found" });
    await prisma.$transaction(async (tx) => {
      await tx.organizerApplication.update({ where: { id: application.id }, data: { status: input.approved ? "APPROVED" : "REJECTED", reviewedAt: new Date() } });
      if (input.approved) await tx.user.update({ where: { id: application.userId }, data: { role: "ORGANIZER" } });
      await tx.auditLog.create({ data: { actorId: req.user!.id, action: input.approved ? "ORGANIZER_APPROVED" : "ORGANIZER_REJECTED", entity: "OrganizerApplication", entityId: application.id } });
    });
    res.json({ ok: true });
  }));

  app.get("/api/v1/events", asyncRoute(async (req, res) => {
    const query = z.object({
      search: z.string().trim().max(100).optional(),
      category: z.string().optional(),
      city: z.string().optional(),
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      maxPrice: z.coerce.number().int().nonnegative().optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(12),
    }).parse(req.query);
    const where = {
      status: "PUBLISHED" as const,
      startsAt: { gte: query.from, lte: query.to },
      ...(query.search ? { title: { contains: query.search, mode: "insensitive" as const } } : {}),
      ...(query.category ? { category: { slug: query.category } } : {}),
      ...(query.city ? { venue: { city: { contains: query.city, mode: "insensitive" as const } } } : {}),
      ...(query.maxPrice !== undefined ? { ticketTypes: { some: { price: { lte: query.maxPrice * 100 } } } } : {}),
    };
    const [events, total] = await prisma.$transaction([
      prisma.event.findMany({
        where, include: { category: true, venue: true, ticketTypes: { select: { id: true, name: true, price: true, capacity: true, reserved: true, sold: true } } },
        orderBy: { startsAt: "asc" }, skip: (query.page - 1) * query.limit, take: query.limit,
      }),
      prisma.event.count({ where }),
    ]);
    res.json({ events, page: query.page, limit: query.limit, total });
  }));

  app.get("/api/v1/events/:id", asyncRoute(async (req, res) => {
    const event = await prisma.event.findFirst({
      where: { OR: [{ id: req.params.id }, { slug: req.params.id }], status: "PUBLISHED" },
      include: { category: true, venue: true, organizer: { select: { id: true, name: true } }, ticketTypes: true, community: { select: { id: true } } },
    });
    if (!event) return res.status(404).json({ error: "Event not found" });
    res.json({ event });
  }));

  app.post("/api/v1/events", authenticate, requireRole("ORGANIZER"), asyncRoute(async (req, res) => {
    const input = z.object({
      title: z.string().trim().min(4).max(160),
      description: z.string().trim().min(20).max(10000),
      categoryId: z.string().min(1),
      venueId: z.string().min(1),
      startsAt: z.coerce.date(),
      endsAt: z.coerce.date(),
      bannerUrl: z.string().url().optional(),
      ticketTypes: z.array(z.object({ name: z.string().trim().min(2).max(80), price: z.number().int().nonnegative(), capacity: z.number().int().positive() })).min(1).max(10),
    }).refine((value) => value.endsAt > value.startsAt, { path: ["endsAt"], message: "End time must be after start time" }).parse(req.body);
    const slug = `${input.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${crypto.randomBytes(4).toString("hex")}`;
    const event = await prisma.event.create({
      data: {
        organizerId: req.user!.id, categoryId: input.categoryId, venueId: input.venueId, title: input.title, slug,
        description: input.description, startsAt: input.startsAt, endsAt: input.endsAt, bannerUrl: input.bannerUrl, status: "PENDING",
        ticketTypes: { create: input.ticketTypes },
      },
    });
    res.status(201).json({ event });
  }));

  app.get("/api/v1/organizer/events", authenticate, requireRole("ORGANIZER"), asyncRoute(async (req, res) => {
    const events = await prisma.event.findMany({
      where: { organizerId: req.user!.id },
      include: { ticketTypes: true, _count: { select: { bookings: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json({ events });
  }));

  app.patch("/api/v1/organizer/events/:id", authenticate, requireRole("ORGANIZER"), asyncRoute(async (req, res) => {
    const input = z.object({
      title: z.string().trim().min(4).max(160).optional(),
      description: z.string().trim().min(20).max(10000).optional(),
      startsAt: z.coerce.date().optional(),
      endsAt: z.coerce.date().optional(),
      bannerUrl: z.string().url().nullable().optional(),
    }).refine((value) => Object.keys(value).length > 0, { message: "Provide at least one field" }).parse(req.body);
    const owned = await prisma.event.findFirst({ where: { id: req.params.id, organizerId: req.user!.id } });
    if (!owned) return res.status(404).json({ error: "Event not found" });
    if (owned.status === "PUBLISHED" || owned.status === "CANCELLED") return res.status(409).json({ error: "Published events cannot be edited here" });
    const startsAt = input.startsAt ?? owned.startsAt;
    const endsAt = input.endsAt ?? owned.endsAt;
    if (endsAt <= startsAt) return res.status(400).json({ error: "End time must be after start time" });
    const event = await prisma.event.update({
      where: { id: owned.id },
      data: { ...input, status: "PENDING", approvedAt: null },
    });
    res.json({ event });
  }));

  app.get("/api/v1/organizer/bookings", authenticate, requireRole("ORGANIZER"), asyncRoute(async (req, res) => {
    const bookings = await prisma.booking.findMany({
      where: { event: { organizerId: req.user!.id }, status: "CONFIRMED" },
      include: { user: { select: { id: true, name: true, email: true } }, event: { select: { id: true, title: true, startsAt: true } }, items: { include: { ticketType: true } }, tickets: true },
      orderBy: { createdAt: "desc" },
    });
    res.json({ bookings });
  }));

  app.get("/api/v1/admin/events/pending", authenticate, requireRole("ADMIN"), asyncRoute(async (_req, res) => {
    const events = await prisma.event.findMany({ where: { status: "PENDING" }, include: { organizer: { select: { id: true, name: true } }, category: true, venue: true } });
    res.json({ events });
  }));

  app.post("/api/v1/admin/events/:id/decision", authenticate, requireRole("ADMIN"), asyncRoute(async (req, res) => {
    const input = z.object({ approved: z.boolean(), note: z.string().max(500).optional() }).parse(req.body);
    const result = await prisma.event.updateMany({
      where: { id: req.params.id, status: "PENDING" },
      data: { status: input.approved ? "PUBLISHED" : "REJECTED", approvedAt: input.approved ? new Date() : null, rejectionNote: input.approved ? null : input.note ?? "Not approved" },
    });
    if (result.count !== 1) return res.status(404).json({ error: "Pending event not found" });
    await prisma.auditLog.create({ data: { actorId: req.user!.id, action: input.approved ? "EVENT_APPROVED" : "EVENT_REJECTED", entity: "Event", entityId: req.params.id } });
    res.json({ ok: true });
  }));

  app.post("/api/v1/bookings", authenticate, requireRole("ATTENDEE"), asyncRoute(async (req, res) => {
    const razorpay = getRazorpay();
    if (!razorpay) return res.status(503).json({ error: "Payments are not configured. Set Razorpay test credentials to enable checkout." });
    const input = z.object({
      eventId: z.string().min(1),
      items: z.array(z.object({ ticketTypeId: z.string().min(1), quantity: z.number().int().min(1).max(10) })).min(1).max(10),
      idempotencyKey: z.string().min(8).max(100),
    }).parse(req.body);
    if (new Set(input.items.map((item) => item.ticketTypeId)).size !== input.items.length) return res.status(400).json({ error: "Ticket categories must not be duplicated" });
    const reservationEndsAt = new Date(Date.now() + 10 * 60 * 1000);
    const booking = await prisma.$transaction(async (tx) => {
      const previous = await tx.booking.findUnique({
        where: { userId_idempotencyKey: { userId: req.user!.id, idempotencyKey: input.idempotencyKey } },
        include: { payment: true },
      });
      if (previous) return previous;
      const event = await tx.event.findFirst({ where: { id: input.eventId, status: "PUBLISHED", startsAt: { gt: new Date() } } });
      if (!event) throw Object.assign(new Error("Event is not available for booking"), { status: 404 });
      let totalAmount = 0;
      const ticketTypes = [];
      for (const requested of input.items) {
        const type = await tx.ticketType.findFirst({ where: { id: requested.ticketTypeId, eventId: event.id } });
        if (!type) throw Object.assign(new Error("Ticket category not found"), { status: 404 });
        if ((type.salesStartAt && type.salesStartAt > new Date()) || (type.salesEndAt && type.salesEndAt <= new Date())) {
          throw Object.assign(new Error("Ticket sales are not open"), { status: 409 });
        }
        const reserved = await tx.$executeRaw`UPDATE "TicketType" SET "reserved" = "reserved" + ${requested.quantity} WHERE "id" = ${type.id} AND "capacity" - "sold" - "reserved" >= ${requested.quantity}`;
        if (reserved !== 1) throw Object.assign(new Error("Not enough tickets available"), { status: 409 });
        totalAmount += type.price * requested.quantity;
        ticketTypes.push({ ...requested, unitPrice: type.price });
      }
      const created = await tx.booking.create({
        data: {
          userId: req.user!.id, eventId: event.id, totalAmount, reservationEndsAt, idempotencyKey: input.idempotencyKey,
          items: { create: ticketTypes.map((item) => ({ ticketTypeId: item.ticketTypeId, quantity: item.quantity, unitPrice: item.unitPrice })) },
          payment: { create: { amount: totalAmount } },
        },
        include: { payment: true },
      });
      return created;
    }, { isolationLevel: "Serializable" });
    if (!booking.payment) return res.status(409).json({ error: "Existing booking has no payment record" });
    if (booking.status === "CONFIRMED") return res.json({ booking, alreadyCompleted: true });
    if (booking.status !== "PENDING" || booking.payment.status !== "CREATED" || booking.reservationEndsAt <= new Date()) {
      return res.status(409).json({ error: "This reservation is no longer payable" });
    }
    if (booking.payment.providerOrderId) return res.json({ booking, orderId: booking.payment.providerOrderId, keyId: process.env.RAZORPAY_KEY_ID });
    try {
      const order = await razorpay.orders.create({ amount: booking.totalAmount, currency: booking.currency, receipt: booking.id });
      await prisma.payment.update({ where: { id: booking.payment.id }, data: { providerOrderId: order.id } });
      res.status(201).json({ booking, orderId: order.id, keyId: process.env.RAZORPAY_KEY_ID });
    } catch (error) {
      await prisma.$transaction(async (tx) => {
        const current = await tx.booking.findUnique({ where: { id: booking.id }, include: { items: true } });
        if (!current || current.status !== "PENDING") return;
        for (const item of current.items) {
          await tx.ticketType.update({ where: { id: item.ticketTypeId }, data: { reserved: { decrement: item.quantity } } });
        }
        await tx.booking.update({ where: { id: booking.id }, data: { status: "EXPIRED" } });
        await tx.payment.update({ where: { id: booking.payment!.id }, data: { status: "FAILED" } });
      });
      throw error;
    }
  }));

  app.post("/api/v1/payments/verify", authenticate, asyncRoute(async (req, res) => {
    const input = z.object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() }).parse(req.body);
    const payment = await prisma.payment.findUnique({
      where: { providerOrderId: input.razorpay_order_id },
      include: { booking: true },
    });
    if (!payment || payment.booking.userId !== req.user!.id) return res.status(404).json({ error: "Payment order not found" });
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) return res.status(503).json({ error: "Payment provider is not configured" });
    const expected = crypto.createHmac("sha256", secret).update(`${input.razorpay_order_id}|${input.razorpay_payment_id}`).digest("hex");
    if (!verifyHmac(expected, input.razorpay_signature)) return res.status(400).json({ error: "Payment signature is invalid" });
    const razorpay = getRazorpay();
    if (!razorpay) return res.status(503).json({ error: "Payment provider is not configured" });
    const providerPayment = await razorpay.payments.fetch(input.razorpay_payment_id);
    if (providerPayment.order_id !== input.razorpay_order_id || providerPayment.amount !== payment.amount || providerPayment.status !== "captured") {
      return res.status(409).json({ error: "Payment has not been captured for this order" });
    }
    const booking = await finalizePayment(payment.id, input.razorpay_payment_id, input.razorpay_signature);
    res.json({ booking });
  }));

  app.post("/api/v1/payments/webhook", asyncRoute(async (req, res) => {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return res.status(503).json({ error: "Webhook secret is not configured" });
    const signature = req.header("x-razorpay-signature");
    if (!signature || !Buffer.isBuffer(req.body)) return res.status(400).json({ error: "Invalid webhook request" });
    const expected = crypto.createHmac("sha256", secret).update(req.body).digest("hex");
    if (!verifyHmac(expected, signature)) return res.status(400).json({ error: "Webhook signature is invalid" });
    const payload = JSON.parse(req.body.toString("utf8")) as {
      event?: string;
      payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; status?: string } } };
    };
    if (payload.event === "payment.captured") {
      const entity = payload.payload?.payment?.entity;
      const orderId = entity?.order_id;
      const providerPaymentId = entity?.id;
      if (orderId && providerPaymentId && entity?.status === "captured") {
        const payment = await prisma.payment.findUnique({ where: { providerOrderId: orderId } });
        if (payment && entity.amount === payment.amount) await finalizePayment(payment.id, providerPaymentId, undefined, payload);
      }
    }
    res.json({ received: true });
  }));

  app.get("/api/v1/bookings", authenticate, asyncRoute(async (req, res) => {
    const bookings = await prisma.booking.findMany({
      where: req.user!.role === "ADMIN" ? {} : { userId: req.user!.id },
      include: { event: { include: { venue: true } }, items: { include: { ticketType: true } }, tickets: true, payment: true },
      orderBy: { createdAt: "desc" },
    });
    res.json({ bookings });
  }));

  app.get("/api/v1/communities", authenticate, asyncRoute(async (req, res) => {
    const communities = await prisma.community.findMany({
      where: { members: { some: { userId: req.user!.id } } },
      include: { event: { select: { id: true, title: true, startsAt: true } }, _count: { select: { members: true, posts: true } } },
    });
    res.json({ communities });
  }));

  app.get("/api/v1/communities/:id/messages", authenticate, asyncRoute(async (req, res) => {
    const member = await prisma.communityMember.findUnique({ where: { communityId_userId: { communityId: req.params.id, userId: req.user!.id } } });
    if (!member) return res.status(403).json({ error: "Join the community to view messages" });
    const messages = await prisma.message.findMany({
      where: { communityId: req.params.id },
      include: { sender: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    res.json({ messages });
  }));

  app.post("/api/v1/communities/:id/join", authenticate, requireRole("ATTENDEE"), asyncRoute(async (req, res) => {
    const community = await prisma.community.findUnique({ where: { id: req.params.id }, select: { id: true, eventId: true } });
    if (!community) return res.status(404).json({ error: "Community not found" });
    const booking = await prisma.booking.findFirst({ where: { eventId: community.eventId, userId: req.user!.id, status: "CONFIRMED" }, select: { id: true } });
    if (!booking) return res.status(403).json({ error: "A confirmed event booking is required to join this community" });
    await prisma.communityMember.upsert({
      where: { communityId_userId: { communityId: community.id, userId: req.user!.id } },
      update: {},
      create: { communityId: community.id, userId: req.user!.id },
    });
    res.status(200).json({ joined: true });
  }));

  app.delete("/api/v1/communities/:id/join", authenticate, asyncRoute(async (req, res) => {
    await prisma.communityMember.deleteMany({ where: { communityId: req.params.id, userId: req.user!.id } });
    res.status(204).end();
  }));

  app.get("/api/v1/communities/:id/posts", authenticate, asyncRoute(async (req, res) => {
    const member = await prisma.communityMember.findUnique({ where: { communityId_userId: { communityId: req.params.id, userId: req.user!.id } } });
    if (!member) return res.status(403).json({ error: "Join the community to view its posts" });
    const posts = await prisma.post.findMany({
      where: { communityId: req.params.id }, include: { author: { select: { id: true, name: true } }, comments: { include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "desc" }, take: 100,
    });
    res.json({ posts });
  }));

  app.post("/api/v1/communities/:id/posts", authenticate, asyncRoute(async (req, res) => {
    const input = z.object({ content: z.string().trim().min(1).max(5000) }).parse(req.body);
    const member = await prisma.communityMember.findUnique({ where: { communityId_userId: { communityId: req.params.id, userId: req.user!.id } } });
    if (!member) return res.status(403).json({ error: "Join the community to post" });
    const post = await prisma.post.create({ data: { communityId: req.params.id, authorId: req.user!.id, content: input.content }, include: { author: { select: { id: true, name: true } } } });
    res.status(201).json({ post });
  }));

  app.get("/api/v1/notifications", authenticate, asyncRoute(async (req, res) => {
    const notifications = await prisma.notification.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: "desc" }, take: 100 });
    res.json({ notifications });
  }));

  app.post("/api/v1/tickets/verify", authenticate, requireRole("ORGANIZER", "ADMIN"), asyncRoute(async (req, res) => {
    const { code } = z.object({ code: z.string().min(20).max(100) }).parse(req.body);
    const ticket = await prisma.ticket.findUnique({
      where: { code },
      include: { booking: { include: { event: true, user: { select: { name: true, email: true } } } }, ticketType: true },
    });
    if (!ticket || ticket.booking.status !== "CONFIRMED") return res.status(404).json({ status: "INVALID" });
    if (req.user!.role === "ORGANIZER" && ticket.booking.event.organizerId !== req.user!.id) return res.status(403).json({ error: "Ticket belongs to another organizer's event" });
    if (ticket.checkedInAt) return res.status(409).json({ status: "ALREADY_USED", checkedInAt: ticket.checkedInAt });
    const result = await prisma.ticket.updateMany({ where: { id: ticket.id, checkedInAt: null }, data: { checkedInAt: new Date() } });
    if (result.count !== 1) return res.status(409).json({ status: "ALREADY_USED" });
    res.json({ status: "VALID", attendee: ticket.booking.user.name, ticketType: ticket.ticketType.name, event: ticket.booking.event.title });
  }));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) return res.status(400).json({ error: "Validation failed", details: err.flatten() });
    const status = typeof err === "object" && err !== null && "status" in err && typeof err.status === "number" ? err.status : 500;
    if (status >= 500) console.error(err);
    return res.status(status).json({ error: status >= 500 ? "Internal server error" : (err as Error).message });
  });
  return app;
}

export { verifyHmac };
