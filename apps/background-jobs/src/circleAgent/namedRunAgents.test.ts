import { describe, expect, it } from "@effect/vitest";
import { namedRunAgents, unnamedRunAgentMessage } from "./namedRunAgents";

describe("namedRunAgents", () => {
  it.each([
    "@Reintersect get Codex to write unit tests for the parser",
    "ask codex to fix it",
    "Can CODEX take this?",
    "Codex's turn on this one",
  ])("finds Codex in %j", (text) => {
    expect(namedRunAgents(text)).toStrictEqual(["codex"]);
  });

  it.each([
    "have Claude Code add retry backoff",
    "claude-code should take this",
    "send it to ClaudeCode",
    "claude code, please",
  ])("finds Claude Code in %j", (text) => {
    expect(namedRunAgents(text)).toStrictEqual(["claudeCode"]);
  });

  it.each([
    "ask Claude what it thinks",
    "the codexes in the archive",
    "see codexify and claudecoder",
    "write unit tests for the parser",
  ])("finds no agent in %j", (text) => {
    expect(namedRunAgents(text)).toStrictEqual([]);
  });

  it("lists both agents once each, Claude Code first, whatever the request's order", () => {
    expect(
      namedRunAgents("Codex or Claude Code, either works. Codex if Claude Code is busy."),
    ).toStrictEqual(["claudeCode", "codex"]);
  });
});

describe("unnamedRunAgentMessage", () => {
  it("names one agent and its key", () => {
    expect(unnamedRunAgentMessage(["codex"])).toBe(
      "The request names Codex, so nothing was recorded yet. Call StartRun again with agent set to codex if the member wants Codex to do this work, or without agent if they do not.",
    );
  });

  it("names both agents and both keys", () => {
    expect(unnamedRunAgentMessage(["claudeCode", "codex"])).toBe(
      "The request names Claude Code and Codex, so nothing was recorded yet. Call StartRun again with agent set to claudeCode or codex if the member wants Claude Code or Codex to do this work, or without agent if they do not.",
    );
  });
});
