import { describe, expect, it } from "@effect/vitest";
import {
  actionFailedLine,
  actionSucceededLine,
  actionUnknownLine,
  forgotLine,
  memoryChangeFailedLine,
  noModelReply,
  rememberedLine,
  staleModelReply,
  toolkitDisplayName,
} from "./copy.ts";

const member = { id: "member_1", name: "Maya" };
const circle = { id: "circle_1", name: "Billing" };

const personMention = {
  type: "mention",
  attrs: { itemType: "person", id: "member_1", text: "Maya", emoji: null, contextLabel: null },
};

const circleMention = {
  type: "mention",
  attrs: { itemType: "circle", id: "circle_1", text: "Billing", emoji: null, contextLabel: null },
};

const text = (value: string) => ({ type: "text", text: value });

describe("model replies", () => {
  it("names the member who needs to connect a model", () => {
    expect(noModelReply(member)).toEqual([
      text("I can't reply until "),
      personMention,
      text(" connects a model in Settings. Mention me again after that."),
    ]);
  });

  it("names the member whose model needs signing in again", () => {
    expect(staleModelReply(member)).toEqual([
      text("I can't reply until "),
      personMention,
      text(" signs in to their model again in Settings. Mention me again after that."),
    ]);
  });
});

describe("action lines", () => {
  it("names the toolkit", () => {
    expect(actionSucceededLine("Linear")).toBe("Made a change in Linear.");
    expect(actionUnknownLine("GitHub")).toBe(
      "A change in GitHub may not have finished. Check GitHub before asking again.",
    );
  });

  it("mentions the member when the toolkit is not connected", () => {
    expect(actionFailedLine({ toolkitName: "Linear", category: "not_connected", member })).toEqual([
      text("Couldn't make the change because "),
      personMention,
      text(" hasn't connected Linear."),
    ]);
  });

  it.each([
    [
      "no_permission",
      "Couldn't make the change because the connection to Linear doesn't have permission.",
    ],
    ["rejected", "Couldn't make the change because Linear rejected it."],
    ["timeout", "Couldn't make the change because Linear took too long."],
    ["unknown", "Couldn't make the change in Linear."],
  ] as const)("explains a %s failure", (category, expected) => {
    expect(actionFailedLine({ toolkitName: "Linear", category, member })).toEqual([text(expected)]);
  });
});

describe("memory lines", () => {
  it("mentions the circle before the fact", () => {
    expect(rememberedLine(circle)).toEqual([
      text("Remembered for everyone in "),
      circleMention,
      text(":"),
    ]);
    expect(forgotLine(circle)).toEqual([
      text("Forgot this for everyone in "),
      circleMention,
      text(":"),
    ]);
  });

  it("ends with a full stop when no fact follows", () => {
    expect(forgotLine(circle, ".")).toEqual([
      text("Forgot this for everyone in "),
      circleMention,
      text("."),
    ]);
  });

  it("explains a failed change by kind", () => {
    expect(memoryChangeFailedLine("remember")).toBe(
      "Couldn't remember that. Mention me to try again.",
    );
    expect(memoryChangeFailedLine("forget")).toBe(
      "Couldn't find anything matching that to forget.",
    );
  });
});

describe("toolkitDisplayName", () => {
  it.each([
    ["linear", "Linear"],
    ["github", "GitHub"],
    ["googledrive", "Google Drive"],
    ["GMAIL", "Gmail"],
    ["asana", "Asana"],
  ])("names %s as %s", (slug, name) => {
    expect(toolkitDisplayName(slug)).toBe(name);
  });
});
