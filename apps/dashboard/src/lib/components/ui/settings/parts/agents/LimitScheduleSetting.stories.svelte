<script module lang="ts">
  import type { ModelWarmupOutcome } from "@reintersect/database/zero";
  import type { LimitScheduleRecord } from "./limitSchedule";
  import type { ConnectedProviderRecord } from "./providerRow";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CurrentConnectionsStoryProvider from "./CurrentConnectionsStoryProvider.svelte";
  import LimitScheduleSetting from "./LimitScheduleSetting.svelte";
  import { limitScheduleAccounts, warmup } from "./storyAccounts";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Automatic limit management",
    parameters: { layout: "fullscreen" },
  });

  const NOW = Date.now();
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const TODAY_SIX_AM = new Date(NOW).setHours(6, 0, 0, 0);
  const SENT_AT = TODAY_SIX_AM <= NOW ? TODAY_SIX_AM : TODAY_SIX_AM - 24 * HOUR;
  const ACCOUNTS = limitScheduleAccounts(NOW);

  const schedule = (overrides: Partial<LimitScheduleRecord> = {}): LimitScheduleRecord => ({
    enabled: true,
    resetMinute: 660,
    weekdays: [1, 2, 3, 4, 5],
    providers: ["AnthropicClaudeCode"],
    timeZone: "Europe/Dublin",
    nextRunAt: null,
    ...overrides,
  });

  const withStatus = (
    account: ConnectedProviderRecord,
    outcome: ModelWarmupOutcome,
  ): ConnectedProviderRecord => ({ ...account, ...warmup(outcome, SENT_AT) });

  const WEEKDAYS = schedule();
  const BOTH_PROVIDERS = schedule({ providers: ["AnthropicClaudeCode", "OpenAICodex"] });
  const CODEX_ONLY = schedule({ providers: ["OpenAICodex"] });
  const BEFORE_FIVE = schedule({ resetMinute: 240 });
  const NEEDS_RECONNECTION = {
    ...withStatus(ACCOUNTS.claude, "NeedsReconnect"),
    refreshFailedAt: SENT_AT,
  };
  const MIXED = [
    withStatus(ACCOUNTS.claude, "Started"),
    withStatus(ACCOUNTS.claudeWork, "AlreadyRunning"),
    withStatus(ACCOUNTS.codexPlus, "Started"),
    withStatus(ACCOUNTS.codexPro, "NoSessionWindow"),
  ];
  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
</script>

<Story name="Loading">
  <CurrentConnectionsStoryProvider accounts="loading" schedule="loading">
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Failed to load">
  <CurrentConnectionsStoryProvider accounts={[ACCOUNTS.claude]} schedule="error">
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="No eligible accounts (hidden)">
  <CurrentConnectionsStoryProvider accounts={[]}>
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="ChatGPT Pro only (hidden)">
  <CurrentConnectionsStoryProvider accounts={[ACCOUNTS.codexPro]}>
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Off">
  <CurrentConnectionsStoryProvider accounts={[ACCOUNTS.claude]}>
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="On weekdays at 11 AM">
  <CurrentConnectionsStoryProvider
    accounts={[ACCOUNTS.claude, ACCOUNTS.claudeWork]}
    schedule={WEEKDAYS}
  >
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="On with both providers">
  <CurrentConnectionsStoryProvider
    accounts={[ACCOUNTS.claude, ACCOUNTS.codexPlus, ACCOUNTS.codexPro]}
    schedule={BOTH_PROVIDERS}
  >
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Reset before 5 AM">
  <CurrentConnectionsStoryProvider accounts={[ACCOUNTS.claude]} schedule={BEFORE_FIVE}>
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Started">
  <CurrentConnectionsStoryProvider
    accounts={[withStatus(ACCOUNTS.claude, "Started")]}
    schedule={WEEKDAYS}
  >
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Already running">
  <CurrentConnectionsStoryProvider
    accounts={[withStatus(ACCOUNTS.claude, "AlreadyRunning")]}
    schedule={WEEKDAYS}
  >
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Needs reconnection">
  <CurrentConnectionsStoryProvider accounts={[NEEDS_RECONNECTION]} schedule={WEEKDAYS}>
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Limited">
  <CurrentConnectionsStoryProvider
    accounts={[withStatus(ACCOUNTS.claude, "Limited")]}
    schedule={WEEKDAYS}
  >
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="No 5-hour window">
  <CurrentConnectionsStoryProvider
    accounts={[
      withStatus(ACCOUNTS.codexPlus, "Started"),
      withStatus(ACCOUNTS.codexPro, "NoSessionWindow"),
    ]}
    schedule={CODEX_ONLY}
  >
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Unverified">
  <CurrentConnectionsStoryProvider
    accounts={[withStatus(ACCOUNTS.claude, "Unverified")]}
    schedule={WEEKDAYS}
  >
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Failed">
  <CurrentConnectionsStoryProvider
    accounts={[withStatus(ACCOUNTS.claude, "Failed")]}
    schedule={WEEKDAYS}
  >
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="Missed">
  <CurrentConnectionsStoryProvider
    accounts={[withStatus(ACCOUNTS.claude, "Missed")]}
    schedule={WEEKDAYS}
  >
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>

<Story name="On a phone" globals={PHONE_VIEWPORT}>
  <CurrentConnectionsStoryProvider accounts={MIXED} schedule={BOTH_PROVIDERS}>
    <LimitScheduleSetting />
  </CurrentConnectionsStoryProvider>
</Story>
