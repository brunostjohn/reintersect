import type { ModelWarmupOutcome } from "@reintersect/database/zero";
import type { ConnectedProviderRecord } from "./providerRow";

const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

const DAY = 24 * HOUR;

const SESSION_WINDOW = 5 * HOUR;

const FRIDAY = 5;

const EVENING = 18;

export const nextFridayEvening = (now: number) => {
  const today = new Date(now);
  const friday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + ((FRIDAY - today.getDay() + 7) % 7),
    EVENING,
  ).getTime();

  return friday > now ? friday : friday + 7 * DAY;
};

export const fableLimit = (usedPercent: number, resetsAt: number) => ({
  family: "fable",
  label: "Fable",
  usedPercent,
  resetsAt,
  limitedUntil: null,
});

const CLAUDE_MAX_20X = {
  planType: "max_20x",
  planName: "Max 20x",
  accountKind: "Personal",
} as const;

const CLAUDE_MAX_5X = { planType: "max_5x", planName: "Max 5x", accountKind: "Personal" } as const;

const CLAUDE_PRO = { planType: "pro", planName: "Pro", accountKind: "Personal" } as const;

const CLAUDE_TEAM = {
  planType: "team",
  planName: "Team",
  accountKind: "Organization",
  organizationName: "Acme Inc",
} as const;

const CODEX_PLUS = {
  provider: "OpenAICodex",
  planType: "plus",
  planName: "Plus",
  accountKind: "Personal",
} as const;

const CODEX_PRO = {
  provider: "OpenAICodex",
  planType: "pro",
  planName: "Pro",
  accountKind: "Personal",
} as const;

const codexBusiness = (organizationName: string) =>
  ({
    provider: "OpenAICodex",
    planType: "business",
    planName: "Business",
    accountKind: "Organization",
    organizationName,
  }) as const;

type StoryAccount = Pick<ConnectedProviderRecord, "id" | "accountEmail"> &
  Partial<ConnectedProviderRecord>;

export const truckloadAccounts = (now: number) => {
  const account = (overrides: StoryAccount, index: number): ConnectedProviderRecord => ({
    provider: "AnthropicClaudeCode",
    refreshFailedAt: null,
    createdAt: now - (60 - index * 2) * DAY,
    planType: null,
    sessionUsedPercent: null,
    sessionResetsAt: null,
    weeklyUsedPercent: null,
    weeklyResetsAt: null,
    usingExtraUsage: false,
    usageObservedAt: now - 3 * MINUTE,
    limitedUntil: null,
    accountKind: null,
    organizationName: null,
    planName: null,
    warmupDayLocal: null,
    warmupOutcome: null,
    warmupAt: null,
    warmupResetsAt: null,
    ...overrides,
  });

  const windows = (session: number | null, weekly: number) => ({
    sessionUsedPercent: session,
    sessionResetsAt: session === null ? null : now + (20 + ((weekly * 7) % 260)) * MINUTE,
    weeklyUsedPercent: weekly,
    weeklyResetsAt: now + (1 + (session ?? weekly) / 20) * DAY,
  });

  const fable = (usedPercent: number) => ({
    scopedLimits: [fableLimit(usedPercent, now + (1 + (usedPercent % 6)) * DAY + 5 * HOUR)],
  });

  const fableEvening = nextFridayEvening(now);

  const claude: readonly StoryAccount[] = [
    {
      id: "claude_bruno",
      accountEmail: "bruno@reintersect.com",
      ...CLAUDE_MAX_20X,
      ...windows(36, 88),
      scopedLimits: [{ ...fableLimit(100, fableEvening), limitedUntil: fableEvening }],
    },
    {
      id: "claude_bruno_acme",
      accountEmail: "bruno@reintersect.com",
      ...CLAUDE_TEAM,
      ...windows(64, 48),
      ...fable(57),
    },
    {
      id: "claude_maya",
      accountEmail: "maya@reintersect.com",
      ...CLAUDE_MAX_5X,
      ...windows(38, 22),
      ...fable(33),
    },
    {
      id: "claude_dev",
      accountEmail: "dev@reintersect.com",
      ...CLAUDE_MAX_20X,
      ...windows(4, 9),
      ...fable(21),
    },
    {
      id: "claude_research",
      accountEmail: "research@acme.dev",
      ...CLAUDE_TEAM,
      ...windows(83, 57),
      ...fable(64),
    },
    {
      id: "claude_design",
      accountEmail: "design@acme.dev",
      ...CLAUDE_TEAM,
      ...windows(27, 71),
      ...fable(45),
    },
    {
      id: "claude_sam",
      accountEmail: "sam@reintersect.com",
      ...CLAUDE_MAX_20X,
      ...windows(46, 18),
      ...fable(26),
    },
    {
      id: "claude_priya",
      accountEmail: "priya@acme.dev",
      ...CLAUDE_TEAM,
      ...windows(9, 36),
      ...fable(38),
    },
    {
      id: "claude_jordan",
      accountEmail: "jordan@reintersect.com",
      ...CLAUDE_PRO,
      ...windows(55, 88),
    },
    {
      id: "claude_lee",
      accountEmail: "lee@reintersect.com",
      ...CLAUDE_MAX_5X,
      ...windows(71, 42),
      ...fable(52),
    },
    {
      id: "claude_ops",
      accountEmail: "ops@reintersect.com",
      ...CLAUDE_PRO,
      ...windows(22, 61),
      ...fable(70),
      refreshFailedAt: now - 2 * DAY,
      usageObservedAt: now - 2 * DAY,
    },
    {
      id: "claude_kim",
      accountEmail: "kim@reintersect.com",
      ...CLAUDE_MAX_5X,
      ...windows(100, 74),
      ...fable(61),
      limitedUntil: now + HOUR + 40 * MINUTE,
    },
    {
      id: "claude_taylor",
      accountEmail: "taylor@acme.dev",
      ...CLAUDE_TEAM,
      ...windows(100, 93),
      ...fable(69),
      limitedUntil: now + 3 * HOUR + 15 * MINUTE,
    },
    {
      id: "claude_chris",
      accountEmail: "chris@reintersect.com",
      ...CLAUDE_MAX_20X,
      ...windows(34, 100),
      ...fable(47),
      usingExtraUsage: true,
    },
  ];

  const codex: readonly StoryAccount[] = [
    { id: "codex_bruno", accountEmail: "bruno@reintersect.com", ...CODEX_PLUS, ...windows(44, 29) },
    { id: "codex_maya", accountEmail: "maya@reintersect.com", ...CODEX_PLUS, ...windows(81, 63) },
    { id: "codex_dev", accountEmail: "dev@reintersect.com", ...CODEX_PLUS, ...windows(7, 12) },
    { id: "codex_ops", accountEmail: "ops@reintersect.com", ...CODEX_PRO, ...windows(null, 96) },
    { id: "codex_sam", accountEmail: "sam@reintersect.com", ...CODEX_PRO, ...windows(null, 34) },
    {
      id: "codex_bruno_acme",
      accountEmail: "bruno@reintersect.com",
      ...codexBusiness("Acme Inc"),
      ...windows(37, 61),
    },
    {
      id: "codex_priya_acme",
      accountEmail: "priya@acme.dev",
      ...codexBusiness("Acme Inc"),
      ...windows(15, 8),
    },
    {
      id: "codex_lee_northwind",
      accountEmail: "lee@northwind.example",
      ...codexBusiness("Northwind"),
      ...windows(58, 47),
    },
  ];

  return [...claude, ...codex].map(account);
};

export const warmup = (outcome: ModelWarmupOutcome, sentAt: number) => ({
  warmupDayLocal: new Date(sentAt + SESSION_WINDOW).toLocaleDateString("en-CA"),
  warmupOutcome: outcome,
  warmupAt: sentAt,
  warmupResetsAt: outcome === "Started" ? sentAt + SESSION_WINDOW : null,
});

export const limitScheduleAccounts = (now: number) => {
  const account = (overrides: StoryAccount): ConnectedProviderRecord => ({
    provider: "AnthropicClaudeCode",
    refreshFailedAt: null,
    createdAt: now - 30 * DAY,
    usageObservedAt: now - 4 * MINUTE,
    ...overrides,
  });

  return {
    claude: account({
      id: "claude_bruno",
      accountEmail: "bruno@reintersect.com",
      ...CLAUDE_MAX_20X,
      sessionUsedPercent: 18,
      sessionResetsAt: now + 3 * HOUR,
      weeklyUsedPercent: 41,
      weeklyResetsAt: now + 4 * DAY,
    }),
    claudeWork: account({
      id: "claude_bruno_acme",
      accountEmail: "bruno@reintersect.com",
      createdAt: now - 12 * DAY,
      ...CLAUDE_TEAM,
      sessionUsedPercent: 52,
      sessionResetsAt: now + HOUR + 20 * MINUTE,
      weeklyUsedPercent: 63,
      weeklyResetsAt: now + 2 * DAY,
    }),
    codexPlus: account({
      id: "codex_bruno",
      accountEmail: "bruno@reintersect.com",
      createdAt: now - 21 * DAY,
      ...CODEX_PLUS,
      sessionUsedPercent: 9,
      sessionResetsAt: now + 4 * HOUR,
      weeklyUsedPercent: 27,
      weeklyResetsAt: now + 5 * DAY,
    }),
    codexPro: account({
      id: "codex_ops",
      accountEmail: "ops@reintersect.com",
      createdAt: now - 9 * DAY,
      ...CODEX_PRO,
      weeklyUsedPercent: 34,
      weeklyResetsAt: now + 3 * DAY,
    }),
  };
};
