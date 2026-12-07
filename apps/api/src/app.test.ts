import { createApp, verifyHmac } from "./app";
import request from "supertest";
import jwt from "jsonwebtoken";

describe("API base behavior", () => {
  it("reports health without a database connection", async () => {
    const response = await request(createApp()).get("/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("documents versioned API entry points", async () => {
    const response = await request(createApp()).get("/api/v1/openapi.json");
    expect(response.status).toBe(200);
    expect(response.body.paths["/api/v1/bookings"]).toBeDefined();
  });

  it("compares signatures without accepting different-length values", () => {
    expect(verifyHmac("abc", "abc")).toBe(true);
    expect(verifyHmac("abc", "abcd")).toBe(false);
    expect(verifyHmac("abc", "abd")).toBe(false);
  });

  it("rejects protected requests without a token", async () => {
    const response = await request(createApp()).get("/api/v1/me");
    expect(response.status).toBe(401);
  });

  it("enforces organizer roles on the server", async () => {
    process.env.JWT_ACCESS_SECRET = "test-access-secret-that-is-at-least-32-characters";
    const token = jwt.sign({ role: "ATTENDEE" }, process.env.JWT_ACCESS_SECRET, { subject: "attendee-id", expiresIn: "15m" });
    const response = await request(createApp()).get("/api/v1/organizer/events").set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(403);
  });
});
