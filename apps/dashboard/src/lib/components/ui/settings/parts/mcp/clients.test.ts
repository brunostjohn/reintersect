import { describe, expect, it } from "vitest";
import { MCP_APPROVAL_STEP, MCP_CLIENTS, matchClientId, PLUGIN_HOSTS } from "./clients";

const SERVER_URL = "https://api.reintersect.com/mcp";

const ALL_TARGETS = [...PLUGIN_HOSTS, ...MCP_CLIENTS];

const stepsFor = (id: string) =>
  ALL_TARGETS.find((client) => client.id === id)?.steps(SERVER_URL) ?? [];

const snippetsOf = (targets: ReadonlyArray<(typeof ALL_TARGETS)[number]>) =>
  targets.flatMap((client) =>
    client.steps(SERVER_URL).flatMap((step) => (step.snippet ? [step.snippet] : [])),
  );

describe("PLUGIN_HOSTS", () => {
  it("offers every host the plugin ships for, in order", () => {
    expect(PLUGIN_HOSTS.map((host) => host.id)).toStrictEqual([
      "claude-code",
      "codex",
      "cursor",
      "opencode",
    ]);
  });

  it("installs Claude Code and Codex from the public marketplace", () => {
    expect(stepsFor("claude-code")[0]?.snippet).toMatchObject({
      language: "bash",
      value:
        "claude plugin marketplace add reintersect/agent-plugins\nclaude plugin install reintersect@reintersect",
    });
    expect(stepsFor("codex")[0]?.snippet).toMatchObject({
      language: "bash",
      value:
        "codex plugin marketplace add reintersect/agent-plugins\ncodex plugin add reintersect@reintersect",
    });
  });

  it("points Cursor at the GitHub marketplace URL and signs in from a shell", () => {
    const [install, login] = stepsFor("cursor");

    expect(install?.snippet?.value).toBe(
      "cursor-agent plugin marketplace add https://github.com/reintersect/agent-plugins\ncursor-agent plugin install reintersect@reintersect",
    );
    expect(login?.snippet).toMatchObject({
      language: "bash",
      value: "node ~/.cursor/plugins/*/reintersect/dist/reintersect-agent.mjs login",
    });
  });

  it("emits valid opencode.json with the plugin and its MCP server", () => {
    const config = stepsFor("opencode")[0]?.snippet;

    expect(config?.language).toBe("json");
    expect(JSON.parse(config?.value ?? "")).toStrictEqual({
      plugin: ["@reintersect/opencode"],
      mcp: {
        reintersect: { type: "local", command: ["npx", "-y", "@reintersect/opencode", "mcp"] },
      },
    });
  });

  it("uses each host's own slash command to sign in", () => {
    expect(stepsFor("claude-code")[1]?.snippet?.value).toBe("/reintersect:login");
    expect(stepsFor("codex")[1]?.snippet?.value).toBe("/reintersect:login");
    expect(stepsFor("opencode")[1]?.snippet?.value).toBe("/reintersect-login");
  });

  it("never asks for the server URL, because the plugin discovers it", () => {
    const values = snippetsOf(PLUGIN_HOSTS).map((snippet) => snippet.value);

    expect(values.length).toBeGreaterThan(0);
    expect(values.some((value) => value.includes(SERVER_URL))).toBe(false);
  });
});

describe("MCP_CLIENTS", () => {
  it("offers every direct client, in order", () => {
    expect(MCP_CLIENTS.map((client) => client.id)).toStrictEqual(["claude", "chatgpt", "other"]);
  });

  it("interpolates the live server URL into every snippet that names it", () => {
    const withUrl = snippetsOf(MCP_CLIENTS)
      .map((snippet) => snippet.value)
      .filter((value) => value.includes("reintersect.com"));

    expect(withUrl.length).toBeGreaterThan(0);
    expect(withUrl.every((value) => value.includes(SERVER_URL))).toBe(true);
  });
});

describe("every setup target", () => {
  it("has exactly three steps with a non-empty title", () => {
    for (const client of ALL_TARGETS) {
      const steps = client.steps(SERVER_URL);

      expect(steps).toHaveLength(3);
      expect(steps.every((step) => step.title.trim().length > 0)).toBe(true);
    }
  });

  it("labels every snippet so the copy control says what it copies", () => {
    const snippets = snippetsOf(ALL_TARGETS);

    expect(snippets.length).toBeGreaterThan(0);
    expect(snippets.every((snippet) => snippet.label.trim().length > 0)).toBe(true);
  });

  it("names the approval the same way on every last step", () => {
    for (const client of ALL_TARGETS) {
      const steps = client.steps(SERVER_URL);
      const last = steps[steps.length - 1];

      expect(last?.description).toContain(MCP_APPROVAL_STEP);
    }
  });

  it("never restates a step title in its own description", () => {
    for (const client of ALL_TARGETS) {
      for (const step of client.steps(SERVER_URL)) {
        expect(step.description ?? "").not.toContain(step.title);
      }
    }
  });
});

describe("matchClientId", () => {
  it.each([
    ["Reintersect for coding agents", "coding-agents"],
    ["Claude", "claude"],
    ["claude", "claude"],
    ["Claude Code", "claude-code"],
    ["claude-code", "claude-code"],
    ["  CLAUDE CODE  ", "claude-code"],
    ["Codex", "codex"],
    ["OpenAI Codex", "codex"],
    ["Cursor", "cursor"],
    ["OpenCode", "opencode"],
    ["ChatGPT", "chatgpt"],
    ["OpenAI Connector", "chatgpt"],
  ])("maps %s to the %s tab", (name, expected) => {
    expect(matchClientId(name)).toBe(expected);
  });

  it("prefers Claude Code over Claude", () => {
    expect(matchClientId("Claude Code 2.1.4")).toBe("claude-code");
  });

  it("returns undefined for a client it does not recognise", () => {
    expect(matchClientId("Some Other Agent")).toBeUndefined();
    expect(matchClientId("Zed")).toBeUndefined();
    expect(matchClientId("VS Code")).toBeUndefined();
    expect(matchClientId("")).toBeUndefined();
  });

  it("does not match a name that merely contains a client name inside a word", () => {
    expect(matchClientId("Precursor")).toBeUndefined();
  });
});
