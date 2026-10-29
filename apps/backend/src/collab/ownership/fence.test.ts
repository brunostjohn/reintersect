import { describe, expect, it } from "@effect/vitest";
import { Array, FastCheck, Option, Order } from "effect";
import { allocateViewEpochs } from "./fence";

describe("allocateViewEpochs", () => {
  it("gives every view the next epochs in order of its previous epoch", () => {
    const allocation = allocateViewEpochs({
      nextViewEpoch: 4,
      views: [
        { id: "b", epoch: 3 },
        { id: "a", epoch: 1 },
      ],
    });

    expect(allocation.views).toEqual([
      { id: "a", previousEpoch: 1, epoch: 4 },
      { id: "b", previousEpoch: 3, epoch: 5 },
    ]);
    expect(allocation.nextViewEpoch).toBe(6);
  });

  it("leaves the counter alone when there are no views", () => {
    expect(allocateViewEpochs({ nextViewEpoch: 7, views: [] })).toEqual({
      views: [],
      nextViewEpoch: 7,
    });
  });

  it("never reuses an epoch even when the counter lags an existing view", () => {
    const allocation = allocateViewEpochs({
      nextViewEpoch: 2,
      views: [
        { id: "a", epoch: 2 },
        { id: "b", epoch: 5 },
      ],
    });

    expect(Array.map(allocation.views, ({ epoch }) => epoch)).toEqual([6, 7]);
    expect(allocation.nextViewEpoch).toBe(8);
  });

  it.prop(
    "allocates strictly increasing fresh epochs above every previous one",
    [
      FastCheck.integer({ min: 1, max: 1000 }),
      FastCheck.uniqueArray(FastCheck.integer({ min: 1, max: 1000 }), { maxLength: 30 }),
    ],
    ([nextViewEpoch, epochs]) => {
      const views = Array.map(epochs, (epoch, index) => ({ id: `view-${index}`, epoch }));
      const allocation = allocateViewEpochs({ nextViewEpoch, views });
      const fresh = Array.map(allocation.views, ({ epoch }) => epoch);
      const previous = Array.map(allocation.views, ({ previousEpoch }) => previousEpoch);
      const steps = Array.zip(fresh, Array.drop(fresh, 1));

      expect(fresh.length).toBe(views.length);
      expect(previous).toEqual(Array.sort(epochs, Order.number));
      expect(Array.every(fresh, (epoch) => epoch >= nextViewEpoch)).toBe(true);
      expect(Array.every(fresh, (epoch) => Array.every(epochs, (old) => epoch > old))).toBe(true);
      expect(Array.every(steps, ([earlier, later]) => later === earlier + 1)).toBe(true);
      expect(allocation.nextViewEpoch).toBe(
        Option.match(Array.last(fresh), {
          onNone: () => nextViewEpoch,
          onSome: (last) => last + 1,
        }),
      );
    },
  );
});
