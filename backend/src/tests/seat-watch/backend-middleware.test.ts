import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { defaultSettings } from "@/shared/admin/settings";
import { getSiteSettings } from "@/backend/lib/admin/settings";
import { middleware } from "../../../seat-watch-app/src/middleware";

vi.mock("@/backend/lib/admin/settings", () => ({ getSiteSettings: vi.fn() }));
const settings = vi.mocked(getSiteSettings);
const request = new NextRequest("http://localhost/api/seat-watch");
beforeEach(() => vi.resetAllMocks());

describe("dedicated Seat Watch service settings", () => {
  it("allows enabled Seat Watch requests", async () => {
    settings.mockResolvedValue({ ...defaultSettings, seatWatch: true });
    expect((await middleware(request)).headers.get("x-middleware-next")).toBe("1");
  });
  it("blocks requests during maintenance", async () => {
    settings.mockResolvedValue({ ...defaultSettings, maintenance: true });
    expect((await middleware(request)).status).toBe(503);
  });
  it("blocks requests when Seat Watch is disabled", async () => {
    settings.mockResolvedValue({ ...defaultSettings, seatWatch: false });
    expect((await middleware(request)).status).toBe(404);
  });
  it("fails closed when shared settings cannot be loaded", async () => {
    settings.mockRejectedValue(new Error("Storage unavailable"));
    expect((await middleware(request)).status).toBe(503);
  });
});
