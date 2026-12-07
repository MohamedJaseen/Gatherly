import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { prisma } from "@gatherly/database";

export async function startJobs() {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL must be set to enable reservation cleanup jobs");
  const connection = new Redis(url, { maxRetriesPerRequest: null });
  const queue = new Queue("gatherly-maintenance", { connection });
  const worker = new Worker("gatherly-maintenance", async (job) => {
    if (job.name !== "expire-bookings") return;
    const expired = await prisma.booking.findMany({
      where: { status: "PENDING", reservationEndsAt: { lte: new Date() } },
      select: { id: true, userId: true, items: true },
      take: 100,
    });
    for (const booking of expired) {
      await prisma.$transaction(async (tx) => {
        const claimed = await tx.booking.updateMany({
          where: { id: booking.id, status: "PENDING", reservationEndsAt: { lte: new Date() } },
          data: { status: "EXPIRED" },
        });
        if (claimed.count !== 1) return;
        for (const item of booking.items) {
          const released = await tx.ticketType.updateMany({
            where: { id: item.ticketTypeId, reserved: { gte: item.quantity } },
            data: { reserved: { decrement: item.quantity } },
          });
          if (released.count !== 1) throw new Error(`Reservation inventory is inconsistent for booking ${booking.id}`);
        }
        await tx.payment.updateMany({ where: { bookingId: booking.id, status: "CREATED" }, data: { status: "FAILED" } });
        await tx.notification.create({
          data: { userId: booking.userId, type: "PAYMENT_EXPIRED", title: "Reservation expired", body: "Your ticket reservation expired before payment was completed." },
        });
      });
    }
  }, { connection, concurrency: 2 });
  worker.on("failed", (job, error) => console.error(`Background job ${job?.name ?? "unknown"} failed`, error));
  await queue.add("expire-bookings", {}, {
    repeat: { every: 60_000 },
    jobId: "expire-bookings",
    removeOnComplete: 100,
    removeOnFail: 500,
  });
  return { queue, worker, connection };
}
