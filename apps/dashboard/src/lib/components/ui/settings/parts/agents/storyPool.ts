import type { ModelShareReserve } from "@reintersect/effect/schema";
import type { PoolRow } from "./poolRows";
import type { ConnectedProviderRecord } from "./providerRow";
import { toProviderRow } from "./providerRow";

const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

const DAY = 24 * HOUR;

export const STORY_POOL_WORKSPACE = "Acme";

export const STORY_POOL_VIEWER = "member-story";

interface StoryShareOptions {
  readonly auth: ConnectedProviderRecord;
  readonly memberId: string;
  readonly name: string;
  readonly reservePercent: ModelShareReserve;
}

export const storyAccount = (
  now: number,
  overrides: Pick<ConnectedProviderRecord, "id"> & Partial<ConnectedProviderRecord>,
): ConnectedProviderRecord => ({
  provider: "AnthropicClaudeCode",
  accountEmail: null,
  refreshFailedAt: null,
  createdAt: now - 30 * DAY,
  planType: null,
  planName: null,
  sessionUsedPercent: 18,
  sessionResetsAt: now + 3 * HOUR,
  weeklyUsedPercent: 32,
  weeklyResetsAt: now + 4 * DAY,
  usingExtraUsage: false,
  usageObservedAt: now - 3 * MINUTE,
  limitedUntil: null,
  accountKind: "Organization",
  organizationName: null,
  scopedLimits: [],
  ...overrides,
});

export type StoryShare = ReturnType<typeof storyShare>;

export const storyShare = ({ auth, memberId, name, reservePercent }: StoryShareOptions) => ({
  organizationId: "organization-story",
  authId: auth.id,
  sharedByMemberId: memberId,
  reservePercent,
  createdAt: 0,
  updatedAt: 0,
  auth,
  sharedByMember: { id: memberId, user: { name } },
});

export const storyPoolAccounts = (now: number) => {
  const opsTeam = storyAccount(now, {
    id: "pool_ops_team",
    accountEmail: "ops@acme.com",
    planType: "team",
    planName: "Team",
  });
  const codexBusiness = storyAccount(now, {
    id: "pool_codex_business",
    provider: "OpenAICodex",
    accountEmail: "agents@acme.com",
    planType: "business",
    sessionUsedPercent: 100,
    weeklyUsedPercent: 64,
    limitedUntil: now + 2 * HOUR + 20 * MINUTE,
  });
  const lapsedTeam = storyAccount(now, {
    id: "pool_lapsed_team",
    accountEmail: "research@acme.com",
    planType: "team",
    refreshFailedAt: now - 6 * HOUR,
  });
  const miaMax = storyAccount(now, {
    id: "pool_mia_max",
    accountEmail: "mia@acme.com",
    planType: "max_20x",
    accountKind: "Personal",
    sessionUsedPercent: 71,
    weeklyUsedPercent: 22,
  });
  const myMax = storyAccount(now, {
    id: "pool_my_max",
    accountEmail: "bruno@acme.com",
    planType: "max_5x",
    accountKind: "Personal",
    sessionUsedPercent: 12,
    weeklyUsedPercent: 9,
  });
  const myCodex = storyAccount(now, {
    id: "pool_my_codex",
    provider: "OpenAICodex",
    accountEmail: "bruno@acme.com",
    planType: "plus",
    accountKind: "Personal",
    usageObservedAt: null,
    sessionUsedPercent: null,
    weeklyUsedPercent: null,
  });

  return { opsTeam, codexBusiness, lapsedTeam, miaMax, myMax, myCodex };
};

export const storyPoolRow = (
  account: ConnectedProviderRecord,
  owner: PoolRow["owner"] = { kind: "workspace" },
): PoolRow => ({ id: account.id, account: toProviderRow(account), owner });
