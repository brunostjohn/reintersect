import { afterEach, describe, expect, it, vi } from "vitest";
import { createOrnamentCapture } from "./ornament";

const analytics = vi.hoisted(() => ({ capture: vi.fn() }));

vi.mock("./index", () => analytics);

afterEach(() => vi.resetAllMocks());

describe("ornament analytics", () => {
  it("captures the surface, gesture and pointer type as closed values", () => {
    createOrnamentCapture("wordmark")({ gesture: "drag", pointer: "touch" });
    expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("landing_ornament_touched", {
      surface: "wordmark",
      gesture: "drag",
      pointer_type: "touch",
    });
  });

  it("captures each gesture at most once per surface", () => {
    const record = createOrnamentCapture("sculpture");
    record({ gesture: "tap", pointer: "touch" });
    record({ gesture: "tap", pointer: "pen" });
    record({ gesture: "hover", pointer: "mouse" });
    record({ gesture: "hover", pointer: "mouse" });
    expect(analytics.capture).toHaveBeenCalledTimes(2);
    expect(analytics.capture).toHaveBeenNthCalledWith(1, "landing_ornament_touched", {
      surface: "sculpture",
      gesture: "tap",
      pointer_type: "touch",
    });
    expect(analytics.capture).toHaveBeenNthCalledWith(2, "landing_ornament_touched", {
      surface: "sculpture",
      gesture: "hover",
      pointer_type: "mouse",
    });
  });
});
