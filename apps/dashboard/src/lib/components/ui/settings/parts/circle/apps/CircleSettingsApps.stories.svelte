<script module lang="ts">
  import type { AppStreamSettingsRowData } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleSettingsApps from "./CircleSettingsApps.svelte";
  import CircleSettingsAppsPlayground from "./CircleSettingsAppsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle apps",
    parameters: { layout: "fullscreen" },
  });

  const HOUR_MS = 60 * 60 * 1000;
  const NOW = Date.now();

  const baseStream = {
    teamId: "team-story",
    avatarKey: null,
    avatarTransformedAt: null,
    avatarUrl: null,
    avatarToolkitSlug: null,
    createdByMemberId: "member-story",
    appInstallId: null,
    createdAt: NOW - 30 * 24 * HOUR_MS,
    updatedAt: NOW - 24 * HOUR_MS,
    revokedAt: null,
    remember: false,
    lastFailureAt: null,
    lastFailureReason: null,
    subscriptions: undefined,
  };

  const STREAMS: ReadonlyArray<AppStreamSettingsRowData> = [
    {
      ...baseStream,
      id: "stream-deploys",
      name: "Deploys",
      delivery: "digest",
      lastEventAt: NOW - 2 * HOUR_MS,
      eventCount: 48,
    },
    {
      ...baseStream,
      id: "stream-github",
      name: "GitHub",
      avatarToolkitSlug: "github",
      delivery: "instant",
      lastEventAt: NOW - 6 * 60 * 1000,
      eventCount: 312,
    },
    {
      ...baseStream,
      id: "stream-legacy",
      name: "Old CI alerts",
      delivery: "digest",
      revokedAt: NOW - 3 * 24 * HOUR_MS,
      lastEventAt: null,
      eventCount: 0,
    },
  ];

  const FAILING_STREAMS: ReadonlyArray<AppStreamSettingsRowData> = [
    ...STREAMS.slice(0, 2),
    {
      ...baseStream,
      id: "stream-sentry",
      name: "Sentry alerts",
      delivery: "instant",
      lastEventAt: NOW - 26 * HOUR_MS,
      lastFailureAt: NOW - 12 * 60 * 1000,
      lastFailureReason: "unrecognized_payload",
      eventCount: 17,
    },
    ...STREAMS.slice(2),
  ];
</script>

<Story name="Loading">
  <CircleSettingsAppsPlayground streams="loading">
    <CircleSettingsApps slug="engineering" />
  </CircleSettingsAppsPlayground>
</Story>

<Story name="Error">
  <CircleSettingsAppsPlayground streams="error">
    <CircleSettingsApps slug="engineering" />
  </CircleSettingsAppsPlayground>
</Story>

<Story name="Empty">
  <CircleSettingsAppsPlayground streams={[]}>
    <CircleSettingsApps slug="engineering" />
  </CircleSettingsAppsPlayground>
</Story>

<Story name="Populated">
  <CircleSettingsAppsPlayground streams={STREAMS}>
    <CircleSettingsApps slug="engineering" />
  </CircleSettingsAppsPlayground>
</Story>

<Story name="Failing">
  <CircleSettingsAppsPlayground streams={FAILING_STREAMS}>
    <CircleSettingsApps slug="engineering" />
  </CircleSettingsAppsPlayground>
</Story>

<Story name="Phone">
  <CircleSettingsAppsPlayground streams={STREAMS}>
    <div class="mx-auto w-[375px] max-w-full">
      <CircleSettingsApps slug="engineering" />
    </div>
  </CircleSettingsAppsPlayground>
</Story>

<Story name="Phone failing">
  <CircleSettingsAppsPlayground streams={FAILING_STREAMS}>
    <div class="mx-auto w-[375px] max-w-full">
      <CircleSettingsApps slug="engineering" />
    </div>
  </CircleSettingsAppsPlayground>
</Story>
