import { describe, expect, it } from "vitest";
import { STATUS_PRESENTATIONS, statusText } from "./status.ts";

describe("STATUS_PRESENTATIONS", () => {
  it("shows done with the success tone and its own glyph", () => {
    expect(STATUS_PRESENTATIONS.done).toMatchObject({ tone: "success", glyph: "circle-check-big" });
    expect(STATUS_PRESENTATIONS.success).toMatchObject({ tone: "success", glyph: "circle-check" });
    expect(STATUS_PRESENTATIONS.failure).toMatchObject({ tone: "danger", glyph: "circle-x" });
  });
});

describe("statusText", () => {
  it("shows the state word when there is no label", () => {
    expect(statusText({ state: "running" })).toStrictEqual({
      visible: "In progress",
      spoken: "In progress",
    });
  });

  it("speaks a label that matches the state word once", () => {
    expect(statusText({ state: "running", label: " in  PROGRESS " })).toStrictEqual({
      visible: " in  PROGRESS ",
      spoken: "In progress",
    });
  });

  it("always speaks the state word beside a custom label", () => {
    expect(statusText({ state: "failure", label: "Build broke" })).toStrictEqual({
      visible: "Build broke",
      spoken: "Build broke, Failed",
    });
  });
});
