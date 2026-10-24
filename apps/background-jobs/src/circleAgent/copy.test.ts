import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option, Predicate } from "effect";
import { proseViolations } from "#voice/check";
import * as copy from "./copy.ts";
import {
  actionFailedLine,
  actionSucceededLine,
  actionUnknownLine,
  agentUnavailableReply,
  forgotLine,
  memoryChangeFailedLine,
  noModelReply,
  privateReplyPointerLine,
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

describe("agent unavailable replies", () => {
  it("names Claude Code when it is not available in the workspace", () => {
    expect(agentUnavailableReply({ agent: "claudeCode", reason: "not_enabled", member })).toEqual([
      text(
        "I can't start a Claude Code run because Claude Code isn't available in this workspace yet.",
      ),
    ]);
  });

  it("names Codex and the member who needs to connect it", () => {
    expect(agentUnavailableReply({ agent: "codex", reason: "not_connected", member })).toEqual([
      text("I can't start a Codex run until "),
      personMention,
      text(" connects Codex in Settings. Mention me again after that."),
    ]);
  });

  it("names Claude Code and the member who needs to sign in again", () => {
    expect(agentUnavailableReply({ agent: "claudeCode", reason: "signed_out", member })).toEqual([
      text("I can't start a Claude Code run until "),
      personMention,
      text(" signs in to Claude Code again in Settings. Mention me again after that."),
    ]);
  });

  it("names Codex when none of its models can be used", () => {
    expect(agentUnavailableReply({ agent: "codex", reason: "model_unavailable", member })).toEqual([
      text("I can't start a Codex run because no Codex model is available to "),
      personMention,
      text(" right now. Check the connection in Settings, then mention me again."),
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

describe("private reply pointer", () => {
  it("tells the circle the answer went to the asker, mentioning them", () => {
    expect(privateReplyPointerLine(member)).toEqual([
      text("I sent you what I found, "),
      personMention,
      text("."),
    ]);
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

const inlineText = (nodes: ReadonlyArray<JSONContent>) =>
  Array.join(
    Array.map(nodes, (node) => node.text ?? String(node.attrs?.text ?? "")),
    "",
  );

const FIXED_LINES = Array.filterMap(Object.entries(copy), ([name, value]) =>
  Predicate.isString(value) ? Option.some([name, value] as const) : Option.none(),
);

const RENDERED_LINES = [
  inlineText(noModelReply(member)),
  inlineText(staleModelReply(member)),
  inlineText(privateReplyPointerLine(member)),
  actionSucceededLine("Linear"),
  actionUnknownLine("Linear"),
  ...Array.map(
    ["not_connected", "no_permission", "rejected", "timeout", "unknown"] as const,
    (category) => inlineText(actionFailedLine({ toolkitName: "Linear", category, member })),
  ),
  inlineText(rememberedLine(circle, ".")),
  inlineText(forgotLine(circle, ".")),
  memoryChangeFailedLine("remember"),
  memoryChangeFailedLine("forget"),
  ...Array.flatMap(["claudeCode", "codex"] as const, (agent) =>
    Array.map(
      ["not_enabled", "not_connected", "signed_out", "model_unavailable"] as const,
      (reason) => inlineText(agentUnavailableReply({ agent, reason, member })),
    ),
  ),
];

describe("voice", () => {
  it.each(FIXED_LINES)("keeps %s in the house voice", (_, line) => {
    expect(proseViolations(line, { emojiCap: 0 })).toEqual([]);
  });

  it.each(RENDERED_LINES)("keeps %s in the house voice", (line) => {
    expect(proseViolations(line, { emojiCap: 0 })).toEqual([]);
  });

  it("covers the chat handoff, requested chat and pointer lines", () => {
    expect(copy.CHAT_HANDOFF_LINE).toBe("This is getting long, so let's keep going here.");
    expect(copy.CHAT_REQUESTED_LINE).toBe("Let's keep going here.");
    expect(copy.CHAT_POINTER_LINE).toBe("This thread continues in a chat.");
    expect(Array.map(FIXED_LINES, ([name]) => name)).toEqual(
      expect.arrayContaining(["CHAT_HANDOFF_LINE", "CHAT_REQUESTED_LINE", "CHAT_POINTER_LINE"]),
    );
  });
});
