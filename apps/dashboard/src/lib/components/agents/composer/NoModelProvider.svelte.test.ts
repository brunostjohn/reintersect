import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NoModelProvider from "$lib/components/agents/composer/NoModelProvider.svelte";
import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/components/agents/composer/ModelSelector.svelte", () => ({ default: () => {} }));

beforeEach(() => {
  cleanup();
  providerConnection.open = false;
});

describe("NoModelProvider", () => {
  it("explains that agents run on the member's own plan when nothing is connected", async () => {
    render(NoModelProvider, { props: { reason: "none" } });

    expect(screen.getByText("No model provider connected")).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: "Connect a provider" }));
    expect(providerConnection.open).toBe(true);
  });

  it("names the single provider whose credentials were rejected", () => {
    render(NoModelProvider, {
      props: { reason: "stale", staleProviders: ["AnthropicClaudeCode"] },
    });

    expect(screen.getByText("Claude Code needs reconnecting")).toBeTruthy();
    expect(screen.getByText(/Claude Code rejected your saved credentials/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeTruthy();
  });

  it("lists every stale provider rather than naming one of them", () => {
    render(NoModelProvider, {
      props: { reason: "stale", staleProviders: ["AnthropicClaudeCode", "OpenAICodex"] },
    });

    expect(screen.getByText("Your model providers need reconnecting")).toBeTruthy();
    expect(screen.getByText(/Claude Code and OpenAI Codex rejected/)).toBeTruthy();
  });

  it("names the conversation's provider and offers the switch copy for a model gap", () => {
    render(NoModelProvider, {
      props: { reason: "missingForModel", requiredProvider: "OpenAICodex", chatId: "chat1" },
    });

    expect(screen.getByText("This conversation runs on OpenAI Codex")).toBeTruthy();
    expect(
      screen.getByText("Switch it to a model from a provider you've connected to reply."),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Connect a provider" })).toBeNull();
  });

  it("keeps the model-gap copy generic when the required provider is unknown", () => {
    render(NoModelProvider, { props: { reason: "missingForModel", chatId: "chat1" } });

    expect(
      screen.getByText("This conversation runs on a provider you haven't connected"),
    ).toBeTruthy();
  });
});
