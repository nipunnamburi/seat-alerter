import assert from "node:assert/strict";
import { test } from "node:test";
import { readSeatWatchResponse } from "./api-response";
test("forwarding loops produce a readable service message", async () => {
  await assert.rejects(readSeatWatchResponse(new Response("Infinite loop detected", { status: 508 })), /forwarding is misconfigured/);
});
test("valid JSON and provider errors remain supported", async () => {
  assert.deepEqual(await readSeatWatchResponse(Response.json({ movies: [] })), { movies: [] });
  await assert.rejects(readSeatWatchResponse(Response.json({ error: "Under maintenance" }, { status: 503 })), /Under maintenance/);
});
