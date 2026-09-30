import { describe, expect, it } from "vitest";
import { readThenWrite } from "./recapFrame";

const nextFrame = () => new Promise(requestAnimationFrame);

describe("readThenWrite", () => {
  it("runs every read queued for a frame before any of their writes", async () => {
    const order: string[] = [];

    readThenWrite(() => {
      order.push("read width");

      return () => order.push("write width");
    });
    readThenWrite(() => {
      order.push("read rows");

      return () => order.push("write rows");
    });

    expect(order).toEqual([]);

    await nextFrame();

    expect(order).toEqual(["read width", "read rows", "write width", "write rows"]);
  });

  it("skips a job cancelled before its frame", async () => {
    const order: string[] = [];
    const cancel = readThenWrite(() => {
      order.push("read");

      return () => order.push("write");
    });

    cancel();
    await nextFrame();

    expect(order).toEqual([]);
  });
});
