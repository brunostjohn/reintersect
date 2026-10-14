import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { LINK_BATCH_MAX_COUNT, linkBatchFlushAt, takeLinkBatch } from "./linkBatch.ts";

const arrivals = (...times: ReadonlyArray<number>) =>
  Array.map(times, (atMs, index) => ({ id: `m${index}`, atMs }));

describe("link micro-batch", () => {
  it("waits for nothing when nobody is waiting", () => {
    expect(linkBatchFlushAt([])).toEqual(Option.none());
  });

  it("sends a lone message 600 ms after it arrives", () => {
    expect(linkBatchFlushAt(arrivals(5000))).toEqual(Option.some(5600));
  });

  it("waits while a burst keeps coming, up to two seconds after its first message", () => {
    expect(linkBatchFlushAt(arrivals(5000, 5300, 5800))).toEqual(Option.some(6400));
    expect(linkBatchFlushAt(arrivals(5000, 5500, 6000, 6500))).toEqual(Option.some(7000));
  });

  it("flushes the moment the eighth message is waiting", () => {
    const burst = arrivals(1000, 1050, 1100, 1150, 1200, 1250, 1300, 1350, 1400);

    expect(linkBatchFlushAt(burst)).toEqual(Option.some(1350));
  });

  it("takes at most eight and leaves the rest for the next flush", () => {
    const burst = arrivals(1000, 1050, 1100, 1150, 1200, 1250, 1300, 1350, 1400, 1450);
    const [batch, rest] = takeLinkBatch(burst);

    expect(batch).toHaveLength(LINK_BATCH_MAX_COUNT);
    expect(Array.map(rest, ({ id }) => id)).toEqual(["m8", "m9"]);
    expect(linkBatchFlushAt(rest)).toEqual(Option.some(2050));
  });
});
