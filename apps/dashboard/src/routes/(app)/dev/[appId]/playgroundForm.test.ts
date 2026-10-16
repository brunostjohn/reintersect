import { describe, expect, it } from "vitest";
import { propsFormOf } from "$lib/components/editor/adapters/integrationPropsForm";
import { attachIssues, formExpresses, propsWithValues, valuesFromProps } from "./playgroundForm";

const form = propsFormOf({
  type: "object",
  properties: {
    question: { type: "string", title: "Question" },
    quorum: { type: "integer" },
    anonymous: { type: "boolean" },
    tone: { enum: ["calm", "urgent"] },
  },
  required: ["question"],
});

describe("valuesFromProps", () => {
  it("reads each field's value from the props object", () => {
    expect(
      valuesFromProps(form, { question: "Ship?", quorum: 3, anonymous: true, tone: "urgent" }),
    ).toEqual({ question: "Ship?", quorum: "3", anonymous: true, tone: '"urgent"' });
  });

  it("skips values the field can't hold", () => {
    expect(valuesFromProps(form, { question: 4, anonymous: "yes", tone: "loud" })).toEqual({});
  });
});

describe("propsWithValues", () => {
  it("writes the form over the props and keeps keys the form doesn't know", () => {
    expect(
      propsWithValues({
        form,
        values: { question: " Ship? ", quorum: "3", anonymous: false, tone: '"calm"' },
        base: { question: "Old", extra: [1] },
      }),
    ).toEqual({ question: "Ship?", extra: [1], quorum: 3, anonymous: false, tone: "calm" });
  });

  it("drops cleared fields and keeps a number the user is still typing as text", () => {
    expect(
      propsWithValues({ form, values: { question: "", quorum: "3x" }, base: { question: "Old" } }),
    ).toEqual({ quorum: "3x", anonymous: false });
  });
});

describe("attachIssues", () => {
  it("puts an issue on the field its path starts with and leaves the rest loose", () => {
    expect(
      attachIssues(form, [
        { path: "question", message: "Too long" },
        { path: "question", message: "Second" },
        { path: "", message: "Missing a prop" },
      ]),
    ).toEqual({
      fields: { question: "Too long" },
      loose: [{ path: "", message: "Missing a prop" }],
    });
  });
});

describe("formExpresses", () => {
  it("is false when a prop needs the JSON editor", () => {
    expect(formExpresses(form)).toBe(true);
    expect(
      formExpresses(propsFormOf({ type: "object", properties: { list: { type: "array" } } })),
    ).toBe(false);
  });
});
