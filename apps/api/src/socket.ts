import { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import jwt, { JwtPayload } from "jsonwebtoken";
import { prisma } from "@gatherly/database";

export function attachSocketServer(server: HttpServer) {
  const io = new Server(server, { cors: { origin: process.env.WEB_URL ?? "http://localhost:3000", credentials: true } });
  io.use((socket, next) => {
    const token = socket.handshake.auth.token as string | undefined;
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!token || !secret || secret.length < 32) return next(new Error("Authentication required"));
    try {
      const payload = jwt.verify(token, secret) as JwtPayload;
      if (typeof payload.sub !== "string") return next(new Error("Invalid access token"));
      socket.data.userId = payload.sub;
      next();
    } catch {
      next(new Error("Invalid access token"));
    }
  });
  io.on("connection", (socket) => {
    socket.on("community:join", async (communityId: string, callback?: (result: { ok: boolean }) => void) => {
      if (typeof communityId !== "string") return callback?.({ ok: false });
      const member = await prisma.communityMember.findUnique({
        where: { communityId_userId: { communityId, userId: socket.data.userId as string } },
        select: { id: true },
      });
      if (!member) return callback?.({ ok: false });
      await socket.join(`community:${communityId}`);
      callback?.({ ok: true });
    });
    socket.on("community:message", async (input: { communityId?: string; content?: string }, callback?: (result: { ok: boolean }) => void) => {
      if (!input || typeof input.communityId !== "string" || typeof input.content !== "string" || input.content.trim().length < 1 || input.content.length > 2000) {
        return callback?.({ ok: false });
      }
      const member = await prisma.communityMember.findUnique({
        where: { communityId_userId: { communityId: input.communityId, userId: socket.data.userId as string } },
        select: { id: true },
      });
      if (!member) return callback?.({ ok: false });
      const message = await prisma.message.create({
        data: { communityId: input.communityId, senderId: socket.data.userId as string, content: input.content.trim() },
        include: { sender: { select: { id: true, name: true } } },
      });
      io.to(`community:${input.communityId}`).emit("community:message", message);
      callback?.({ ok: true });
    });
  });
  return io;
}
