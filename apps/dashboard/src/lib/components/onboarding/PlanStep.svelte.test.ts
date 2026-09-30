import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlanStep from "$lib/components/onboarding/PlanStep.svelte";
import { resetConnectedProviders } from "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte";

const mocks = vi.hoisted(() => ({
  back: vi.fn(),
  continue: vi.fn(),
  finishLater: vi.fn(),
  skip: vi.fn(),
  viewed: vi.fn(),
}));

vi.mock("$lib/components/onboarding/useOnboardingFlow.svelte", async () => {
  const { Option } = await import("effect");
  const { OWNER_STEPS } = await import("$lib/components/onboarding/steps");

  return {
    useOnboardingFlow: () => ({
      awaitingRole: false,
      back: mocks.back,
      canAdvance: true,
      canFinishLater: true,
      continue: mocks.continue,
      current: Option.none(),
      finishLater: mocks.finishLater,
      flow: "owner",
      index: OWNER_STEPS.length - 1,
      redirectTarget: Option.none(),
      skip: mocks.skip,
      steps: OWNER_STEPS,
      viewed: mocks.viewed,
    }),
  };
});

vi.mock("@reintersect/zero", () => ({
  queries: { ai: { modelProviders: vi.fn() } },
  mutators: { ai: { disconnectProvider: vi.fn() } },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({
    mutate: vi.fn(() => ({ client: Promise.resolve(), server: Promise.resolve() })),
  }),
}));

vi.mock("$lib/components/zero", async () => {
  const { connectedProviders } = await import(
    "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte"
  );

  return { useZeroQuery: () => connectedProviders };
});

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "user_1" }),
}));

vi.mock("$lib/effect", () => ({
  eq: {
    mutationOptions: (options: unknown) => options,
    queryOptions: (options: unknown) => options,
  },
  ModelRPCClient: {},
}));

vi.mock("@tanstack/svelte-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/svelte-query")>();

  return {
    ...actual,
    createMutation: () => ({ isPending: false, mutate: vi.fn() }),
    createQuery: () => ({ data: undefined, error: null, isFetching: false }),
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  };
});

const CONNECTED = [
  {
    id: "auth_claude_1",
    provider: "AnthropicClaudeCode",
    accountEmail: "bruno@reintersect.com",
    createdAt: Date.now(),
    refreshFailedAt: null,
  },
];

const STALE = [
  {
    id: "auth_codex_1",
    provider: "OpenAICodex",
    accountEmail: "bruno@reintersect.com",
    createdAt: Date.now(),
    refreshFailedAt: Date.now(),
  },
];

beforeEach(() => {
  resetConnectedProviders();
});

afterEach(cleanup);

describe("PlanStep", () => {
  it("offers both plans and says the step can wait", () => {
    render(PlanStep);

    expect(screen.getByRole("button", { name: /Claude Code/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /OpenAI Codex/ })).toBeTruthy();
    expect(screen.getByText("You can connect a plan later in Agents settings.")).toBeTruthy();
  });

  it("hands the primary action to the connect flow while a plan is being connected", async () => {
    render(PlanStep);

    await fireEvent.click(screen.getByRole("button", { name: /Claude Code/ }));

    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    expect(screen.getByRole("button", { name: "Choose a different plan" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeTruthy();
  });

  it("keeps the auth flow mounted when credentials sync before its success response", async () => {
    render(PlanStep);

    await fireEvent.click(screen.getByRole("button", { name: /Claude Code/ }));
    resetConnectedProviders({ current: CONNECTED });
    await tick();

    expect(screen.getByRole("button", { name: "Choose a different plan" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
  });

  it("moves on instead of asking again once a plan is connected", async () => {
    resetConnectedProviders({ current: CONNECTED });

    render(PlanStep);

    expect(screen.getByText(/Connected\. You can add another plan later in/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Agents settings" }).getAttribute("href")).toBe(
      "/settings/agents",
    );
    expect(screen.queryByRole("button", { name: /OpenAI Codex/ })).toBeNull();

    const primary = screen.getByRole("button", { name: "Continue" });
    expect(primary.className).toContain("bg-brand-600");

    await fireEvent.click(primary);
    expect(mocks.continue).toHaveBeenCalledOnce();
  });

  it("asks for a plan again when the only connected plan went stale", () => {
    resetConnectedProviders({ current: STALE });

    render(PlanStep);

    expect(screen.queryByText(/Connected\. You can add another plan later in/)).toBeNull();
    expect(screen.getByRole("button", { name: /Claude Code/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /OpenAI Codex/ })).toBeTruthy();
    expect(screen.getByText("You can connect a plan later in Agents settings.")).toBeTruthy();
  });

  it("moves on when a healthy plan sits beside a stale one", () => {
    resetConnectedProviders({ current: [...CONNECTED, ...STALE] });

    render(PlanStep);

    expect(screen.getByText(/Connected\. You can add another plan later in/)).toBeTruthy();
    expect(screen.getByText("Needs reconnection")).toBeTruthy();
    expect(screen.queryByText("You can connect a plan later in Agents settings.")).toBeNull();
  });
});
