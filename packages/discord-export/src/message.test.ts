import { describe, expect, it } from "@effect/vitest";
import { buildDiscordMessage } from "#testing/message";
import { classifyDiscordMessage } from "./message.ts";

const human = { id: "1", username: "ada", displayName: "Ada", avatarUrl: null, isBot: false };

const bot = { ...human, isBot: true };

describe("classifyDiscordMessage", () => {
  it.each([
    [0, "keep"],
    [19, "keep"],
    [21, "keep"],
    [20, "bot"],
    [23, "bot"],
    [1, "noise"],
    [6, "noise"],
    [7, "noise"],
    [12, "noise"],
    [18, "noise"],
    [22, "noise"],
    [24, "noise"],
    [25, "noise"],
    [27, "noise"],
    [44, "noise"],
    [46, "noise"],
    [-1, "noise"],
  ] as const)("classifies a human message of type %s as %s", (type, expected) => {
    expect(classifyDiscordMessage(buildDiscordMessage({ type, author: human }))).toBe(expected);
  });

  it.each([0, 19, 21])("classifies a bot author's type %s message as bot", (type) => {
    expect(classifyDiscordMessage(buildDiscordMessage({ type, author: bot }))).toBe("bot");
  });

  it("classifies a webhook message as bot", () => {
    expect(classifyDiscordMessage(buildDiscordMessage({ isWebhook: true }))).toBe("bot");
  });

  it("keeps system messages from bots as noise", () => {
    expect(classifyDiscordMessage(buildDiscordMessage({ type: 7, author: bot }))).toBe("noise");
  });
});
