<script module lang="ts">
  import type { AppStreamSettingsRowData } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { appStreamActivityFixture } from "$lib/story/turnStateFixtures";
  import AppStreamDialogsPlayground from "./AppStreamDialogsPlayground.svelte";
  import EditAppStreamDialog from "./EditAppStreamDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle apps/Edit app stream",
    parameters: { layout: "fullscreen" },
  });

  const DAY_MS = 24 * 60 * 60 * 1000;
  const NOW = Date.now();

  const TOOLKIT_STREAM: AppStreamSettingsRowData = {
    id: "stream-github",
    teamId: "team-story",
    name: "GitHub",
    delivery: "instant",
    remember: false,
    avatarKey: null,
    avatarTransformedAt: null,
    avatarUrl: null,
    avatarToolkitSlug: "github",
    createdByMemberId: "member-story",
    appInstallId: null,
    createdAt: NOW - 30 * DAY_MS,
    updatedAt: NOW - DAY_MS,
    revokedAt: null,
    lastFailureAt: null,
    lastFailureReason: null,
    ...appStreamActivityFixture({
      id: "stream-github",
      lastEventAt: NOW - 60 * 60 * 1000,
      eventCount: 312,
    }),
    subscriptions: undefined,
  };

  const UPLOADED_STREAM: AppStreamSettingsRowData = {
    ...TOOLKIT_STREAM,
    id: "stream-deploys",
    name: "Deploys",
    delivery: "digest",
    avatarKey: "team-story/app-stream/stream-deploys/avatar",
    avatarToolkitSlug: null,
  };

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Toolkit avatar">
  <AppStreamDialogsPlayground>
    <EditAppStreamDialog open slug="engineering" stream={TOOLKIT_STREAM} onOpenChange={() => {}} />
  </AppStreamDialogsPlayground>
</Story>

<Story name="Uploaded avatar">
  <AppStreamDialogsPlayground>
    <EditAppStreamDialog open slug="engineering" stream={UPLOADED_STREAM} onOpenChange={() => {}} />
  </AppStreamDialogsPlayground>
</Story>

<Story name="Phone" globals={phoneViewport}>
  <AppStreamDialogsPlayground>
    <EditAppStreamDialog open slug="engineering" stream={TOOLKIT_STREAM} onOpenChange={() => {}} />
  </AppStreamDialogsPlayground>
</Story>
