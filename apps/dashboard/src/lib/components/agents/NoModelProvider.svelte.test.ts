import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NoModelProvider from "$lib/components/agents/NoModelProvider.svelte";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

beforeEach(cleanup);

describe("NoModelProvider", () => {
  it("explains that agents run on the member's own plan when nothing is connected", () => {
    render(NoModelProvider, { props: { reason: "none" } });

    expect(screen.getByText("No model provider connected")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Connect a provider" }).getAttribute("href")).toBe(
      "/settings/agents",
    );
  });

  it("names the single provider whose credentials were rejected", () => {
    render(NoModelProvider, {
      props: { reason: "stale", staleProviders: ["AnthropicClaudeCode"] },
    });

    expect(screen.getByText("Claude Code needs reconnecting")).toBeTruthy();
    expect(screen.getByText(/Claude Code rejected your saved credentials/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Reconnect" })).toBeTruthy();
  });

  it("lists every stale provider rather than naming one of them", () => {
    render(NoModelProvider, {
      props: { reason: "stale", staleProviders: ["AnthropicClaudeCode", "OpenAICodex"] },
    });

    expect(screen.getByText("Your model providers need reconnecting")).toBeTruthy();
    expect(screen.getByText(/Claude Code and OpenAI Codex rejected/)).toBeTruthy();
  });
});
