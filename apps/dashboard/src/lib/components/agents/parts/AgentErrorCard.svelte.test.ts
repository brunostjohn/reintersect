import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AgentErrorCard from "$lib/components/agents/parts/AgentErrorCard.svelte";
import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const error = (overrides: Partial<AgentErrorData> = {}): AgentErrorData => ({
  kind: "provider-overloaded",
  phase: "failed",
  provider: "AnthropicClaudeCode",
  title: "Anthropic is overloaded",
  detail: "Anthropic is turning requests away because its servers are at capacity.",
  retryable: true,
  ...overrides,
});

beforeEach(cleanup);

describe("AgentErrorCard", () => {
  it("names the provider in the failure it renders", () => {
    render(AgentErrorCard, { props: { data: error() } });

    expect(screen.getByText("Anthropic is overloaded")).toBeTruthy();
    expect(screen.getByText(/servers are at capacity/)).toBeTruthy();
  });

  it("wires the retry button to the caller", async () => {
    const onRetry = vi.fn();
    render(AgentErrorCard, { props: { data: error(), onRetry } });

    await fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("offers reconnection alongside the retry when the credentials are the problem", async () => {
    render(AgentErrorCard, {
      props: {
        data: error({
          kind: "provider-credentials",
          title: "Anthropic rejected your connection",
          retryable: false,
        }),
        onRetry: vi.fn(),
      },
    });

    providerConnection.open = false;
    await fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(providerConnection.open).toBe(true);
    expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
  });

  it("still offers a retry on a usage limit, in case the member fixed it themselves", () => {
    const onRetry = vi.fn();
    render(AgentErrorCard, {
      props: { data: error({ kind: "provider-usage-limit", retryable: false }), onRetry },
    });

    expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Reconnect" })).toBeNull();
  });

  it("hides Try again when nothing can be retried", () => {
    render(AgentErrorCard, { props: { data: error() } });

    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  it("offers Dismiss instead of Try again when the card can only be dismissed", async () => {
    const onDismiss = vi.fn();
    render(AgentErrorCard, { props: { data: error(), onDismiss } });

    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("shows the attempt counter while a retry is in flight, and no retry button", () => {
    render(AgentErrorCard, {
      props: { data: error({ phase: "retrying", attempt: 2, maxAttempts: 4 }) },
    });

    expect(screen.getByText(/Attempt 2 of 4/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });

  it("announces a failure assertively but a self-healing retry politely", async () => {
    const { rerender } = render(AgentErrorCard, { props: { data: error() } });

    expect(screen.getByTestId("agent-error-card").getAttribute("role")).toBe("alert");

    await rerender({ data: error({ phase: "retrying", attempt: 2, maxAttempts: 4 }) });

    expect(screen.getByTestId("agent-error-card").getAttribute("role")).toBe("status");
  });

  it("collapses to a quiet line once the retry succeeded", () => {
    render(AgentErrorCard, { props: { data: error({ phase: "recovered" }) } });

    expect(screen.getByTestId("agent-error-recovered")).toBeTruthy();
    expect(screen.getByText("Anthropic is overloaded. Recovered.")).toBeTruthy();
    expect(screen.queryByTestId("agent-error-card")).toBeNull();
  });

  it("counts down to the provider's reset when it gave one", () => {
    const resetsAt = Math.floor(Date.now() / 1000) + 7200;

    render(AgentErrorCard, {
      props: { data: error({ kind: "provider-usage-limit", retryable: false, resetsAt }) },
    });

    expect(screen.getByText(/Resets in 2 hours/)).toBeTruthy();
  });
});
