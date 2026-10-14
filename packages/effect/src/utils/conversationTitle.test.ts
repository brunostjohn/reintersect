import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { conversationHasByline, conversationTitleText } from "./conversationTitle";

describe("conversationTitleText", () => {
  it("prefers the written title over the machine title", () => {
    expect(
      conversationTitleText({ written: "Pricing page", machine: "Pricing page launch plan" }),
    ).toEqual(Option.some("Pricing page"));
  });

  it("falls back to the machine title when nobody wrote one", () => {
    expect(
      conversationTitleText({ written: "", machine: "Weekly planning call moved to Tuesday" }),
    ).toEqual(Option.some("Weekly planning call moved to Tuesday"));
    expect(conversationTitleText({ written: "  \n ", machine: " Launch checklist " })).toEqual(
      Option.some("Launch checklist"),
    );
    expect(conversationTitleText({ written: null, machine: "Launch checklist" })).toEqual(
      Option.some("Launch checklist"),
    );
  });

  it("has no title when both are missing or blank", () => {
    expect(conversationTitleText({ written: "", machine: null })).toEqual(Option.none());
    expect(conversationTitleText({ written: undefined, machine: "   " })).toEqual(Option.none());
  });
});

describe("conversationHasByline", () => {
  it("keeps the byline for conversations a person, an app or an import started", () => {
    expect(conversationHasByline("member")).toBe(true);
    expect(conversationHasByline("external")).toBe(true);
    expect(conversationHasByline("app")).toBe(true);
    expect(conversationHasByline("imported")).toBe(true);
    expect(conversationHasByline(undefined)).toBe(true);
  });

  it("drops the byline when Reintersect derived the conversation", () => {
    expect(conversationHasByline("agent")).toBe(false);
  });
});
