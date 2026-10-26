import { cleanup, fireEvent, getDefaultNormalizer, render, screen } from "@testing-library/svelte";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { formatLimitedUntil } from "$lib/components/ui/settings/parts/agents/accountUsage";
import { resetConnectedProviders } from "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte";
import LimitScheduleSetting from "$lib/components/ui/settings/parts/agents/LimitScheduleSetting.svelte";
import { minuteLabel, weekdayLabel } from "$lib/components/ui/settings/parts/agents/limitSchedule";

const mocks = vi.hoisted(() => ({
  setLimitSchedule: vi.fn(),
  schedule: {
    current: undefined as unknown,
    loading: false,
    error: undefined as unknown,
    refetch: () => {},
  },
}));

vi.mock("@reintersect/zero", () => ({
  queries: { ai: { modelProviders: () => "modelProviders", limitSchedule: () => "limitSchedule" } },
  mutators: { ai: { setLimitSchedule: vi.fn() } },
}));

vi.mock("$lib/components/zero", async () => {
  const { connectedProviders } = await import(
    "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte"
  );

  return {
    useZeroQuery: (query: () => unknown) =>
      query() === "limitSchedule" ? mocks.schedule : connectedProviders,
    useZeroMutation: () => ({ isPending: false, mutate: mocks.setLimitSchedule }),
  };
});

vi.mock("$lib/utils/browserTimeZone", () => ({ browserTimeZone: () => "Europe/Dublin" }));

const HOUR = 60 * 60 * 1000;

const EXACT = { normalizer: getDefaultNormalizer({ collapseWhitespace: false }) };

const CLAUDE = {
  id: "auth_claude_1",
  provider: "AnthropicClaudeCode",
  accountEmail: "bruno@reintersect.com",
  createdAt: Date.now(),
  refreshFailedAt: null,
};

const CODEX_PLUS = {
  id: "auth_codex_plus",
  provider: "OpenAICodex",
  accountEmail: "bruno@reintersect.com",
  sessionUsedPercent: 12,
  sessionResetsAt: Date.now() + 3 * HOUR,
  weeklyUsedPercent: 20,
  weeklyResetsAt: Date.now() + 72 * HOUR,
  usageObservedAt: Date.now(),
};

const CODEX_PRO_WEEKLY_ONLY = {
  id: "auth_codex_pro",
  provider: "OpenAICodex",
  accountEmail: "ops@reintersect.com",
  weeklyUsedPercent: 34,
  weeklyResetsAt: Date.now() + 72 * HOUR,
  usageObservedAt: Date.now(),
};

const DRAFT = {
  enabled: true,
  resetMinute: 660,
  weekdays: [1, 2, 3, 4, 5],
  providers: ["AnthropicClaudeCode"],
  timeZone: "Europe/Dublin",
};

const STORED = { ...DRAFT, userId: "user_1", nextRunAt: null };

const resetSchedule = (overrides: Partial<typeof mocks.schedule> = {}) => {
  Object.assign(
    mocks.schedule,
    { current: undefined, loading: false, error: undefined, refetch: () => {} },
    overrides,
  );
};

const clock = (at: number) => formatLimitedUntil(new Date(at), new Date());

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  cleanup();
  mocks.setLimitSchedule.mockReset();
  resetConnectedProviders();
  resetSchedule();
});

describe("LimitScheduleSetting", () => {
  it("stays hidden while no connected account has a 5-hour window", () => {
    resetConnectedProviders({ current: [CODEX_PRO_WEEKLY_ONLY] });

    render(LimitScheduleSetting);

    expect(screen.queryByRole("region", { name: "Automatic limit management" })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("renders nothing while the schedule is still loading", () => {
    resetConnectedProviders({ current: [CLAUDE] });
    resetSchedule({ loading: true });

    render(LimitScheduleSetting);

    expect(screen.queryByRole("region", { name: "Automatic limit management" })).toBeNull();
  });

  it("offers a retry instead of a switch when the schedule fails to load", async () => {
    const refetch = vi.fn();
    resetConnectedProviders({ current: [CLAUDE] });
    resetSchedule({ error: new Error("offline"), refetch });

    render(LimitScheduleSetting);

    expect(screen.getByText("Couldn't load your limit schedule")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("sends the whole schedule when it is turned on", async () => {
    resetConnectedProviders({ current: [CLAUDE] });

    render(LimitScheduleSetting);

    await fireEvent.click(
      screen.getByRole("switch", { name: "Reset your 5-hour limits on a schedule" }),
    );

    expect(mocks.setLimitSchedule).toHaveBeenCalledWith(DRAFT);
  });

  it("sends the new reset time with the rest of the schedule", async () => {
    resetConnectedProviders({ current: [CLAUDE] });
    resetSchedule({ current: STORED });

    render(LimitScheduleSetting);

    expect(screen.getByText(`Sends a short message at ${minuteLabel(360)}`, EXACT)).toBeTruthy();

    await fireEvent.keyDown(screen.getByRole("combobox", { name: "Fresh limits at" }), {
      key: "Enter",
    });
    await fireEvent.pointerUp(await screen.findByRole("option", { name: minuteLabel(540) }));

    expect(mocks.setLimitSchedule).toHaveBeenCalledWith({ ...DRAFT, resetMinute: 540 });
  });

  it("says the message goes out the night before when the reset is before 5 AM", () => {
    resetConnectedProviders({ current: [CLAUDE] });
    resetSchedule({ current: { ...STORED, resetMinute: 240 } });

    render(LimitScheduleSetting);

    expect(
      screen.getByText(`Sends a short message at ${minuteLabel(1380)} the night before`, EXACT),
    ).toBeTruthy();
  });

  it("adds a day in weekday order", async () => {
    resetConnectedProviders({ current: [CLAUDE] });
    resetSchedule({ current: STORED });

    render(LimitScheduleSetting);

    await fireEvent.click(screen.getByRole("button", { name: weekdayLabel(6, "long") }));

    expect(mocks.setLimitSchedule).toHaveBeenCalledWith({
      ...DRAFT,
      weekdays: [1, 2, 3, 4, 5, 6],
    });
  });

  it("keeps the last selected day pressed and sends nothing when it is clicked", async () => {
    resetConnectedProviders({ current: [CLAUDE] });
    resetSchedule({ current: { ...STORED, weekdays: [3] } });

    render(LimitScheduleSetting);

    const wednesday = screen.getByRole("button", { name: weekdayLabel(3, "long") });

    expect(wednesday.getAttribute("aria-pressed")).toBe("true");

    await fireEvent.click(wednesday);

    expect(mocks.setLimitSchedule).not.toHaveBeenCalled();
    expect(wednesday.getAttribute("aria-pressed")).toBe("true");
  });

  it("offers providers only when two are eligible and keeps the last one checked", async () => {
    resetConnectedProviders({ current: [CLAUDE, CODEX_PLUS] });
    resetSchedule({ current: STORED });

    render(LimitScheduleSetting);

    const claude = screen.getByRole("checkbox", { name: "Claude Code" });

    expect(claude.getAttribute("aria-checked")).toBe("true");
    expect(
      screen.getByRole("checkbox", { name: "OpenAI Codex" }).getAttribute("aria-checked"),
    ).toBe("false");

    await fireEvent.click(claude);

    expect(mocks.setLimitSchedule).not.toHaveBeenCalled();
    expect(claude.getAttribute("aria-checked")).toBe("true");
  });

  it("hides the provider choice when only one provider is eligible", () => {
    resetConnectedProviders({ current: [CLAUDE, CODEX_PRO_WEEKLY_ONLY] });
    resetSchedule({ current: STORED });

    render(LimitScheduleSetting);

    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("shows when the warm-up started and when the limit resets", () => {
    const startedAt = Date.now() - HOUR;
    const resetsAt = startedAt + 5 * HOUR;
    const started = {
      ...CLAUDE,
      warmupOutcome: "Started",
      warmupAt: startedAt,
      warmupResetsAt: resetsAt,
    };
    resetConnectedProviders({ current: [started] });
    resetSchedule({ current: STORED });

    render(LimitScheduleSetting);

    const statuses = screen.getByTestId("limit-statuses");

    expect(statuses.textContent).toContain("bruno@reintersect.com");
    expect(
      screen.getByText(`Started at ${clock(startedAt)} · resets at ${clock(resetsAt)}`, EXACT),
    ).toBeTruthy();
  });

  it("shows no status lines while the schedule is off", () => {
    const started = {
      ...CLAUDE,
      warmupOutcome: "Started",
      warmupAt: Date.now() - HOUR,
      warmupResetsAt: Date.now() + 4 * HOUR,
    };
    resetConnectedProviders({ current: [started] });
    resetSchedule({ current: { ...STORED, enabled: false } });

    render(LimitScheduleSetting);

    expect(screen.queryByTestId("limit-statuses")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Fresh limits at" })).toBeNull();
  });
});
