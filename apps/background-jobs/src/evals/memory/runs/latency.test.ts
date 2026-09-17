import { describe, expect, it } from "@effect/vitest";
import { memoryEvalLatency } from "#evals/memory/runs/latency";

describe("memoryEvalLatency", () => {
  it("reports nulls for an empty input", () => {
    expect(memoryEvalLatency([])).toEqual({ meanMs: null, p95Ms: null });
  });

  it("returns the single duration as both the mean and the p95", () => {
    expect(memoryEvalLatency([1200])).toEqual({ meanMs: 1200, p95Ms: 1200 });
  });

  it("averages every duration and ignores input order", () => {
    expect(memoryEvalLatency([300, 100, 200]).meanMs).toBe(200);
    expect(memoryEvalLatency([100, 200, 300]).meanMs).toBe(200);
  });

  it("takes the nearest-rank p95 from the sorted durations", () => {
    const twenty = Array.from({ length: 20 }, (_, index) => (index + 1) * 100);

    expect(memoryEvalLatency(twenty).p95Ms).toBe(1900);
    expect(memoryEvalLatency([...twenty].reverse()).p95Ms).toBe(1900);
  });

  it("rounds the rank up so a short sample reports its slowest call", () => {
    expect(memoryEvalLatency([100, 900]).p95Ms).toBe(900);
    expect(memoryEvalLatency([100, 200, 300, 400, 5000]).p95Ms).toBe(5000);
  });

  it("keeps the p95 below the maximum once the sample is long enough", () => {
    const forty = Array.from({ length: 40 }, (_, index) => (index + 1) * 10);

    expect(memoryEvalLatency(forty).p95Ms).toBe(380);
  });
});
