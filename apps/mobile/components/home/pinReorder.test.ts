/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Option } from "effect";
import { pinStepMove } from "./pinReorder";

const IDS = ["a", "b", "c", "d"];

describe("pinStepMove", () => {
  it("moves a pin up between the pins around its upper neighbour", () => {
    expect(pinStepMove({ ids: IDS, id: "c", direction: "up" })).toStrictEqual(
      Option.some({ beforeId: "a", afterId: "b" }),
    );
  });

  it("moves a pin down past its lower neighbour", () => {
    expect(pinStepMove({ ids: IDS, id: "b", direction: "down" })).toStrictEqual(
      Option.some({ beforeId: "c", afterId: "d" }),
    );
  });

  it("puts a pin first with no pin before it", () => {
    expect(pinStepMove({ ids: IDS, id: "b", direction: "up" })).toStrictEqual(
      Option.some({ beforeId: null, afterId: "a" }),
    );
  });

  it("puts a pin last with no pin after it", () => {
    expect(pinStepMove({ ids: IDS, id: "c", direction: "down" })).toStrictEqual(
      Option.some({ beforeId: "d", afterId: null }),
    );
  });

  it("can't move past either end or move a pin that isn't there", () => {
    expect(pinStepMove({ ids: IDS, id: "a", direction: "up" })).toStrictEqual(Option.none());
    expect(pinStepMove({ ids: IDS, id: "d", direction: "down" })).toStrictEqual(Option.none());
    expect(pinStepMove({ ids: IDS, id: "z", direction: "up" })).toStrictEqual(Option.none());
  });
});
