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

const lostSession = error({
  kind: "session-unrecoverable",
  title: "Couldn't restore Claude Code's session",
  detail:
    "Claude Code's workspace was replaced and its earlier session couldn't be restored. A fresh session keeps this conversation, but Claude Code starts without its earlier working memory.",
  retryable: false,
});

beforeEach(cleanup);

describe("AgentErrorCard", () => {
  it("waits for the streamed error title and phase before rendering a card", async () => {
    const view = render(AgentErrorCard, { props: { data: {} } });

    expect(screen.queryByRole("alert")).toBeNull();
    await view.rerender({ data: { phase: "failed", title: "The run failed" } });
    expect(screen.getByRole("alert").textContent).toContain("The run failed");
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });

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

  it("offers a fresh session in place of Try again when the earlier session is gone", async () => {
    const onRetry = vi.fn();
    render(AgentErrorCard, {
      props: { data: lostSession, canWrite: true, onRetry },
    });

    expect(screen.getByText("Couldn't restore Claude Code's session")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Start fresh session" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("hides the fresh session action from a viewer who can't write", () => {
    render(AgentErrorCard, {
      props: { data: lostSession, canWrite: false, onRetry: vi.fn() },
    });

    expect(screen.getByText(/earlier working memory/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("hides the fresh session action on a reply that can no longer be retried", () => {
    render(AgentErrorCard, { props: { data: lostSession, canWrite: true } });

    expect(screen.queryByRole("button", { name: "Start fresh session" })).toBeNull();
  });

  it("renders an account switch and an opened draft as a quiet line with the title alone", async () => {
    const { rerender } = render(AgentErrorCard, {
      props: {
        data: error({
          kind: "account-switched",
          phase: "recovered",
          title: "Continued on b@example.com",
        }),
      },
    });

    expect(screen.getByTestId("agent-note").textContent?.trim()).toBe("Continued on b@example.com");
    expect(screen.queryByText(/Recovered/)).toBeNull();

    await rerender({
      data: error({
        kind: "draft-published",
        phase: "recovered",
        title: "Opened draft PR #42 in acme/widget with the unpublished work",
      }),
    });

    expect(screen.getByTestId("agent-note").textContent?.trim()).toBe(
      "Opened draft PR #42 in acme/widget with the unpublished work",
    );
    expect(screen.queryByTestId("agent-error-card")).toBeNull();
  });

  it("swaps Try again for Resume when available while every account waits on its reset", async () => {
    const onResumeWhenAvailable = vi.fn();
    const resetsAt = Math.floor(Date.now() / 1000) + 9 * 3600;

    render(AgentErrorCard, {
      props: {
        data: error({
          kind: "provider-usage-limit",
          retryable: false,
          resetsAt,
          failedStreamId: "stream-1",
        }),
        onRetry: vi.fn(),
        onResumeWhenAvailable,
      },
    });

    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Add account/ })).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: /Resume when available/ }));
    expect(onResumeWhenAvailable).toHaveBeenCalledOnce();
  });

  it("shows when a scheduled resume picks back up, as a calm status", () => {
    const resetsAt = Math.floor(Date.now() / 1000) + 2 * 3600;

    render(AgentErrorCard, {
      props: {
        data: error({
          kind: "provider-usage-limit",
          retryable: false,
          resetsAt,
          nextAttemptAt: (resetsAt + 60) * 1000,
          failedStreamId: "stream-1",
        }),
        onRetry: vi.fn(),
        onResumeWhenAvailable: vi.fn(),
      },
    });

    expect(screen.getByTestId("agent-error-card").getAttribute("role")).toBe("status");
    expect(screen.getByTestId("agent-error-resumes-at").textContent).toMatch(/Picks back up/);
    expect(screen.queryByText(/Resets in/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Resume when available/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });

  it("brings Try again back when another account is ready", () => {
    render(AgentErrorCard, {
      props: {
        data: error({
          kind: "provider-usage-limit",
          retryable: false,
          resetsAt: Math.floor(Date.now() / 1000) + 9 * 3600,
          failedStreamId: "stream-1",
        }),
        accountReady: true,
        onRetry: vi.fn(),
        onResumeWhenAvailable: vi.fn(),
      },
    });

    expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Resume when available/ })).toBeNull();
  });

  it("counts down to the provider's reset when it gave one", () => {
    const resetsAt = Math.floor(Date.now() / 1000) + 7200;

    render(AgentErrorCard, {
      props: { data: error({ kind: "provider-usage-limit", retryable: false, resetsAt }) },
    });

    expect(screen.getByText(/Resets in 2 hours/)).toBeTruthy();
  });
});
