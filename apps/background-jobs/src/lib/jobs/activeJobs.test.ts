import { describe, expect, it } from "@effect/vitest";
import { activeJobCount, trackActiveJob } from "./activeJobs";

describe("trackActiveJob", () => {
  it("counts a job for as long as its processor runs", async () => {
    const observed: number[] = [];
    const processor = trackActiveJob(() => {
      observed.push(activeJobCount());
      return Promise.resolve();
    });

    expect(activeJobCount()).toBe(0);

    await processor();

    expect(observed).toEqual([1]);
    expect(activeJobCount()).toBe(0);
  });

  it("counts every job a concurrent worker is running", async () => {
    const release: Array<() => void> = [];
    const processor = trackActiveJob(
      () =>
        new Promise<void>((resolve) => {
          release.push(resolve);
        }),
    );

    const running = [processor(), processor(), processor()];

    expect(activeJobCount()).toBe(3);

    for (const resolve of release) resolve();

    await Promise.all(running);

    expect(activeJobCount()).toBe(0);
  });

  it("forwards the processor arguments and result", async () => {
    const processor = trackActiveJob((left: number, right: number) =>
      Promise.resolve(left + right),
    );

    await expect(processor(2, 3)).resolves.toBe(5);
  });

  it("releases the count when the processor rejects", async () => {
    const processor = trackActiveJob(() => Promise.reject(new Error("job failed")));

    await expect(processor()).rejects.toThrow("job failed");
    expect(activeJobCount()).toBe(0);
  });
});
