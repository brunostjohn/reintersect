import { describe, expect, it } from "vitest";
import { MCP_APPROVAL_STEP, MCP_CLIENTS, matchClientId } from "./clients";

const SERVER_URL = "https://api.reintersect.com/mcp";

const stepsFor = (id: string) =>
  MCP_CLIENTS.find((client) => client.id === id)?.steps(SERVER_URL) ?? [];

describe("MCP_CLIENTS", () => {
  it("offers every client the mock lists, in order", () => {
    expect(MCP_CLIENTS.map((client) => client.id)).toStrictEqual([
      "coding-agents",
      "claude",
      "claude-code",
      "cursor",
      "chatgpt",
      "other",
    ]);
  });

  it("gives every client exactly three steps with a non-empty title", () => {
    for (const client of MCP_CLIENTS) {
      const steps = client.steps(SERVER_URL);

      expect(steps).toHaveLength(3);
      expect(steps.every((step) => step.title.trim().length > 0)).toBe(true);
    }
  });

  it("interpolates the live server URL into every snippet that names it", () => {
    const snippets = MCP_CLIENTS.flatMap((client) =>
      client.steps(SERVER_URL).flatMap((step) => (step.snippet ? [step.snippet.value] : [])),
    );
    const withUrl = snippets.filter((snippet) => snippet.includes("reintersect.com"));

    expect(withUrl.length).toBeGreaterThan(0);
    expect(withUrl.every((snippet) => snippet.includes(SERVER_URL))).toBe(true);
  });

  it("emits valid JSON for the config-file client", () => {
    const cursor = stepsFor("cursor")[1]?.snippet;

    expect(cursor?.language).toBe("json");
    expect(JSON.parse(cursor?.value ?? "")).toStrictEqual({
      mcpServers: { reintersect: { url: SERVER_URL } },
    });
  });

  it("labels every snippet so the copy control says what it copies", () => {
    const snippets = MCP_CLIENTS.flatMap((client) =>
      client.steps(SERVER_URL).flatMap((step) => (step.snippet ? [step.snippet] : [])),
    );

    expect(snippets.length).toBeGreaterThan(0);
    expect(snippets.every((snippet) => snippet.label.trim().length > 0)).toBe(true);
  });

  it("names the approval the same way on every client's last step", () => {
    for (const client of MCP_CLIENTS) {
      const steps = client.steps(SERVER_URL);
      const last = steps[steps.length - 1];

      expect(last?.description).toContain(MCP_APPROVAL_STEP);
    }
  });

  it("never restates a step title in its own description", () => {
    for (const client of MCP_CLIENTS) {
      for (const step of client.steps(SERVER_URL)) {
        expect(step.description ?? "").not.toContain(step.title);
      }
    }
  });

  it("uses the CLI command for Claude Code", () => {
    expect(stepsFor("claude-code")[0]?.snippet?.value).toBe(
      `claude mcp add --transport http reintersect ${SERVER_URL}`,
    );
  });

  it("installs the coding-agent plugin from the public marketplace", () => {
    const [install, login] = stepsFor("coding-agents");

    expect(install?.snippet?.language).toBe("bash");
    expect(install?.snippet?.value).toContain(
      "claude plugin marketplace add reintersect/agent-plugins",
    );
    expect(install?.description).toContain(
      "codex plugin marketplace add reintersect/agent-plugins",
    );
    expect(login?.snippet?.value).toBe("/reintersect:login");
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
    ["Cursor", "cursor"],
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
