import assert from "node:assert/strict";
import test from "node:test";
import { formatLimaDateTime } from "@/lib/time";

test("formats audit instants in Peru time regardless of server timezone", () => {
  const formatted = formatLimaDateTime("2026-09-28T03:00:00.000Z");

  assert.match(formatted, /27\/09\/26/);
  assert.match(formatted, /10:00/);
  assert.match(formatted, /p\. m\./);
});
