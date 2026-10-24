<script module lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { StoryAccounts } from "./CurrentConnectionsStoryProvider.svelte";
  import type { ConnectedProviderRecord } from "./providerRow";
  import type { StoryShare } from "./storyPool";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import CurrentConnections from "./CurrentConnections.svelte";
  import CurrentConnectionsStoryProvider from "./CurrentConnectionsStoryProvider.svelte";
  import { fableLimit, nextFridayEvening, truckloadAccounts } from "./storyAccounts";
  import { STORY_POOL_VIEWER, storyShare } from "./storyPool";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Model providers",
    parameters: { layout: "fullscreen" },
  });

  const NOW = Date.now();
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;
  const FRIDAY_EVENING = nextFridayEvening(NOW);

  type StoryAccount = Pick<ConnectedProviderRecord, "id"> & Partial<ConnectedProviderRecord>;

  const account = (overrides: StoryAccount): ConnectedProviderRecord => ({
    provider: "AnthropicClaudeCode",
    accountEmail: null,
    refreshFailedAt: null,
    createdAt: NOW - 40 * DAY,
    planType: null,
    sessionUsedPercent: null,
    sessionResetsAt: null,
    weeklyUsedPercent: null,
    weeklyResetsAt: null,
    usingExtraUsage: false,
    usageObservedAt: NOW - 4 * MINUTE,
    limitedUntil: null,
    accountKind: null,
    organizationName: null,
    planName: null,
    ...overrides,
  });

  const CLAUDE_MAX_20X = account({
    id: "claude_bruno",
    accountEmail: "bruno@reintersect.com",
    planType: "max_20x",
    planName: "Max 20x",
    accountKind: "Personal",
    sessionUsedPercent: 51,
    sessionResetsAt: NOW + 2 * HOUR + 14 * MINUTE,
    weeklyUsedPercent: 14,
    weeklyResetsAt: NOW + 4 * DAY + 3 * HOUR,
    scopedLimits: [fableLimit(42, NOW + 4 * DAY + 3 * HOUR)],
  });

  const CLAUDE_TEAM = account({
    id: "claude_maya",
    accountEmail: "maya@reintersect.com",
    createdAt: NOW - 12 * DAY,
    planType: "team",
    planName: "Team",
    accountKind: "Organization",
    organizationName: "Acme Inc",
    sessionUsedPercent: 84,
    sessionResetsAt: NOW + 47 * MINUTE,
    weeklyUsedPercent: 38,
    weeklyResetsAt: NOW + 2 * DAY + 5 * HOUR,
    scopedLimits: [fableLimit(67, NOW + 2 * DAY + 5 * HOUR)],
  });

  const CODEX_PRO = account({
    id: "codex_ops",
    provider: "OpenAICodex",
    accountEmail: "ops@reintersect.com",
    createdAt: NOW - 30 * DAY,
    planType: "pro",
    planName: "Pro",
    accountKind: "Personal",
    weeklyUsedPercent: 96,
    weeklyResetsAt: NOW + 20 * HOUR,
  });

  const CODEX_BUSINESS = account({
    id: "codex_bruno",
    provider: "OpenAICodex",
    accountEmail: "bruno@reintersect.com",
    createdAt: NOW - 9 * DAY,
    planType: "business",
    planName: "Business",
    accountKind: "Organization",
    organizationName: "Acme Inc",
    sessionUsedPercent: 37,
    sessionResetsAt: NOW + 3 * HOUR + 20 * MINUTE,
    weeklyUsedPercent: 61,
    weeklyResetsAt: NOW + 3 * DAY,
  });

  const LIMITED = account({
    id: "claude_limited",
    accountEmail: "maya@reintersect.com",
    planType: "max_5x",
    planName: "Max 5x",
    accountKind: "Personal",
    sessionUsedPercent: 100,
    sessionResetsAt: NOW + HOUR + 40 * MINUTE,
    weeklyUsedPercent: 64,
    weeklyResetsAt: NOW + 3 * DAY,
    limitedUntil: NOW + HOUR + 40 * MINUTE,
    scopedLimits: [fableLimit(58, NOW + 3 * DAY)],
  });

  const EXTRA_USAGE = account({
    id: "codex_extra",
    provider: "OpenAICodex",
    accountEmail: "bruno@reintersect.com",
    planType: "plus",
    planName: "Plus",
    accountKind: "Personal",
    sessionUsedPercent: 23,
    sessionResetsAt: NOW + 4 * HOUR,
    weeklyUsedPercent: 100,
    weeklyResetsAt: NOW + DAY + 6 * HOUR,
    usingExtraUsage: true,
  });

  const NEEDS_RECONNECTION = account({
    id: "claude_expired",
    accountEmail: "bruno@reintersect.com",
    planType: "pro",
    planName: "Pro",
    accountKind: "Personal",
    refreshFailedAt: NOW - 2 * DAY,
    weeklyUsedPercent: 22,
    weeklyResetsAt: NOW + 5 * DAY,
    usageObservedAt: NOW - 2 * DAY,
  });

  const STALE = account({
    id: "claude_stale",
    accountEmail: "bruno@reintersect.com",
    planType: "max_20x",
    planName: "Max 20x",
    accountKind: "Personal",
    sessionUsedPercent: 64,
    sessionResetsAt: NOW - 30 * MINUTE,
    weeklyUsedPercent: 41,
    weeklyResetsAt: NOW + 3 * DAY,
    usageObservedAt: NOW - 3 * HOUR,
    scopedLimits: [fableLimit(30, NOW + 3 * DAY)],
  });

  const NO_USAGE_YET = account({
    id: "codex_new",
    provider: "OpenAICodex",
    accountEmail: "bruno@reintersect.com",
    createdAt: NOW - 2 * MINUTE,
    usageObservedAt: null,
  });

  const CLAUDE_WORK = account({
    id: "claude_bruno_work",
    accountEmail: "bruno@reintersect.com",
    createdAt: NOW - 6 * DAY,
    planType: "team",
    planName: "Team",
    accountKind: "Organization",
    organizationName: "Acme Inc",
    sessionUsedPercent: 12,
    sessionResetsAt: NOW + 3 * HOUR + 50 * MINUTE,
    weeklyUsedPercent: 8,
    weeklyResetsAt: NOW + 6 * DAY,
    scopedLimits: [fableLimit(20, NOW + 6 * DAY)],
  });

  const CODEX_PERSONAL = account({
    id: "codex_bruno_personal",
    provider: "OpenAICodex",
    accountEmail: "bruno@reintersect.com",
    createdAt: NOW - 21 * DAY,
    planType: "plus",
    planName: "Plus",
    accountKind: "Personal",
    sessionUsedPercent: 44,
    sessionResetsAt: NOW + HOUR + 5 * MINUTE,
    weeklyUsedPercent: 29,
    weeklyResetsAt: NOW + 2 * DAY,
  });

  const CODEX_WORK_UNNAMED = account({
    id: "codex_bruno_work",
    provider: "OpenAICodex",
    accountEmail: "bruno@reintersect.com",
    createdAt: NOW - 3 * DAY,
    planType: "business",
    planName: "Business",
    accountKind: "Organization",
    sessionUsedPercent: 6,
    sessionResetsAt: NOW + 4 * HOUR + 30 * MINUTE,
    weeklyUsedPercent: 3,
    weeklyResetsAt: NOW + 6 * DAY + 12 * HOUR,
  });

  const FABLE_LIMITED = account({
    id: "claude_bruno_fable_limited",
    accountEmail: "bruno@reintersect.com",
    planType: "max_20x",
    planName: "Max 20x",
    accountKind: "Personal",
    sessionUsedPercent: 36,
    sessionResetsAt: NOW + HOUR + 52 * MINUTE,
    weeklyUsedPercent: 88,
    weeklyResetsAt: NOW + 2 * DAY + 8 * HOUR,
    scopedLimits: [{ ...fableLimit(100, FRIDAY_EVENING), limitedUntil: FRIDAY_EVENING }],
  });

  const FABLE_HEADROOM = account({
    id: "claude_maya_fable_headroom",
    accountEmail: "maya@reintersect.com",
    createdAt: NOW - 12 * DAY,
    planType: "max_5x",
    planName: "Max 5x",
    accountKind: "Personal",
    sessionUsedPercent: 22,
    sessionResetsAt: NOW + 3 * HOUR + 10 * MINUTE,
    weeklyUsedPercent: 41,
    weeklyResetsAt: NOW + 4 * DAY + 6 * HOUR,
    scopedLimits: [fableLimit(28, NOW + 4 * DAY + 6 * HOUR)],
  });

  const SEVERAL = [CODEX_BUSINESS, CLAUDE_TEAM, CODEX_PRO, CLAUDE_MAX_20X];
  const BESIDE_A_GROUP = [CLAUDE_MAX_20X, CLAUDE_TEAM, CODEX_PRO];
  const PERSONAL_AND_WORK = [CLAUDE_MAX_20X, CLAUDE_WORK, CODEX_PERSONAL, CODEX_WORK_UNNAMED];
  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const TRUCKLOAD = truckloadAccounts(NOW);

  const SHARED_MAX = [
    storyShare({
      auth: CLAUDE_MAX_20X,
      memberId: STORY_POOL_VIEWER,
      name: "Bruno St John",
      reservePercent: 50,
    }),
  ];

  const openAccountMenu = async (canvasElement: HTMLElement) => {
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await page.findByRole("button", { name: "Actions for bruno@reintersect.com (Personal)" }),
    );
  };

  const expandClaude = async (canvasElement: HTMLElement) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: /^Claude Code\s*14 accounts$/ }),
    );
  };

  const rightClickProviderTitle = async (canvasElement: HTMLElement) => {
    const row = await within(canvasElement).findByTestId("account-row");

    await userEvent.pointer({
      keys: "[MouseRight]",
      target: within(row).getByText("Claude Code", { selector: "span" }),
    });
  };

  const openAddProvider = async (canvasElement: HTMLElement) => {
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: "Add provider" }),
    );
    await expect(await page.findByRole("menuitem", { name: "Claude Code" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "OpenAI Codex" })).toBeVisible();
    await expect(page.queryByText(/Add another/)).toBeNull();
  };
</script>

{#snippet themed(accounts: StoryAccounts, theme: StoryTheme, shares: readonly StoryShare[] = [])}
  <CurrentConnectionsStoryProvider {accounts} {shares} {theme}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
{/snippet}

<Story name="Loading">
  <CurrentConnectionsStoryProvider accounts="loading">
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Failed to load">
  <CurrentConnectionsStoryProvider accounts="error">
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="No accounts">
  <CurrentConnectionsStoryProvider accounts={[]}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="One Claude account">
  <CurrentConnectionsStoryProvider accounts={[CLAUDE_MAX_20X]}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Several accounts across both providers">
  <CurrentConnectionsStoryProvider accounts={SEVERAL}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Several accounts on a phone" globals={PHONE_VIEWPORT}>
  <CurrentConnectionsStoryProvider accounts={SEVERAL}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Personal and work accounts">
  <CurrentConnectionsStoryProvider accounts={PERSONAL_AND_WORK}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Limited account">
  <CurrentConnectionsStoryProvider accounts={[CLAUDE_MAX_20X, LIMITED]}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Fable limit reached">
  <CurrentConnectionsStoryProvider accounts={[FABLE_LIMITED, FABLE_HEADROOM]}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Using extra usage">
  <CurrentConnectionsStoryProvider accounts={[EXTRA_USAGE]}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Needs reconnection">
  <CurrentConnectionsStoryProvider accounts={[NEEDS_RECONNECTION]}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Stale usage">
  <CurrentConnectionsStoryProvider accounts={[STALE]}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="No usage yet">
  <CurrentConnectionsStoryProvider accounts={[NO_USAGE_YET]}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Truckload">
  <CurrentConnectionsStoryProvider accounts={TRUCKLOAD}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Truckload expanded" play={({ canvasElement }) => expandClaude(canvasElement)}>
  <CurrentConnectionsStoryProvider accounts={TRUCKLOAD}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Truckload on a phone" globals={PHONE_VIEWPORT}>
  <CurrentConnectionsStoryProvider accounts={TRUCKLOAD}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story
  name="Truckload search"
  play={async ({ canvasElement }) => {
    await expandClaude(canvasElement);
    await userEvent.type(
      await within(canvasElement).findByRole("searchbox", { name: "Filter Claude Code accounts" }),
      "acme",
    );
  }}
>
  <CurrentConnectionsStoryProvider accounts={TRUCKLOAD}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Shared with the workspace">
  <CurrentConnectionsStoryProvider accounts={[CLAUDE_MAX_20X]} shares={SHARED_MAX}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Share with the workspace" play={({ canvasElement }) => openAccountMenu(canvasElement)}>
  <CurrentConnectionsStoryProvider accounts={[CLAUDE_MAX_20X]}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Shared account menu" play={({ canvasElement }) => openAccountMenu(canvasElement)}>
  <CurrentConnectionsStoryProvider accounts={[CLAUDE_MAX_20X]} shares={SHARED_MAX}>
    <CurrentConnections />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="One account, dark">{@render themed([CLAUDE_MAX_20X], "dark")}</Story>

<Story name="One account, light">{@render themed([CLAUDE_MAX_20X], "light")}</Story>

<Story name="One account needs reconnection, dark">
  {@render themed([NEEDS_RECONNECTION], "dark")}
</Story>

<Story name="One account needs reconnection, light">
  {@render themed([NEEDS_RECONNECTION], "light")}
</Story>

<Story name="One limited account, dark">{@render themed([LIMITED], "dark")}</Story>

<Story name="One limited account, light">{@render themed([LIMITED], "light")}</Story>

<Story name="One account with no usage yet, dark">{@render themed([NO_USAGE_YET], "dark")}</Story>

<Story name="One account with no usage yet, light">
  {@render themed([NO_USAGE_YET], "light")}
</Story>

<Story name="One shared account, dark">
  {@render themed([CLAUDE_MAX_20X], "dark", SHARED_MAX)}
</Story>

<Story name="One shared account, light">
  {@render themed([CLAUDE_MAX_20X], "light", SHARED_MAX)}
</Story>

<Story name="One account beside a group, dark">{@render themed(BESIDE_A_GROUP, "dark")}</Story>

<Story name="One account beside a group, light">{@render themed(BESIDE_A_GROUP, "light")}</Story>

<Story name="One account beside a group on a phone" globals={PHONE_VIEWPORT}>
  {@render themed(BESIDE_A_GROUP, "dark")}
</Story>

<Story
  name="Add provider, a second account reads as the provider name"
  play={({ canvasElement }) => openAddProvider(canvasElement)}
>
  {@render themed([CLAUDE_MAX_20X], "dark")}
</Story>

<Story
  name="Add provider opens a drawer on a phone"
  globals={PHONE_VIEWPORT}
  play={({ canvasElement }) => openAddProvider(canvasElement)}
>
  {@render themed(BESIDE_A_GROUP, "dark")}
</Story>

<Story
  name="One account, right-click the provider"
  play={({ canvasElement }) => rightClickProviderTitle(canvasElement)}
>
  {@render themed([CLAUDE_MAX_20X], "dark", SHARED_MAX)}
</Story>
