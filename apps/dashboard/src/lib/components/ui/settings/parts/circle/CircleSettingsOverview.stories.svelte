<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_HOST_POPULATED } from "$lib/components/connect/connectSettingsStoryFixtures";
  import CircleIntegrationsPlayground from "./CircleIntegrationsPlayground.svelte";
  import CircleNotificationsPlayground from "./CircleNotificationsPlayground.svelte";
  import CircleOverviewPlayground from "./CircleOverviewPlayground.svelte";
  import CircleSettingsNotifications from "./CircleSettingsNotifications.svelte";
  import CircleSettingsOverview from "./CircleSettingsOverview.svelte";
  import CircleSettingsSkeleton from "./CircleSettingsSkeleton.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle settings",
    parameters: { layout: "fullscreen" },
  });

  const SLUG = "design-systems";
  const MUTED_UNTIL = Date.now() + 5 * 60 * 60 * 1000;
  const CREATED_AT = Date.UTC(2026, 0, 1);

  interface StreamOptions {
    id: string;
    name: string;
    toolkit?: string;
    subscribed?: boolean;
  }

  const stream = ({ id, name, toolkit, subscribed }: StreamOptions) => ({
    id,
    name,
    avatarKey: null,
    avatarUrl: null,
    avatarToolkitSlug: toolkit ?? null,
    createdAt: CREATED_AT,
    revokedAt: null,
    subscriptions: subscribed === undefined ? undefined : { subscribed, lastSeenAt: null },
  });

  const STREAMS = [
    stream({ id: "stream-github", name: "GitHub", toolkit: "github" }),
    stream({ id: "stream-sentry", name: "Sentry alerts", toolkit: "sentry", subscribed: false }),
    stream({ id: "stream-linear", name: "Linear triage", toolkit: "linear" }),
    stream({ id: "stream-stripe", name: "Stripe payouts", toolkit: "stripe", subscribed: true }),
    stream({ id: "stream-vercel", name: "Vercel builds", toolkit: "vercel" }),
    stream({ id: "stream-deploys", name: "Deploys" }),
  ];

  const CHAT_CIRCLE = {
    kind: "chat",
    external: false,
    visibility: "public",
    joinPolicy: "open",
  } as const;
  const EXTERNAL_CHAT_CIRCLE = { ...CHAT_CIRCLE, external: true } as const;
</script>

<Story name="Overview">
  <CircleIntegrationsPlayground>
    <CircleSettingsOverview slug={SLUG} />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Normal circle has no Connections row">
  <CircleOverviewPlayground>
    <CircleSettingsOverview slug={SLUG} />
  </CircleOverviewPlayground>
</Story>

<Story name="Everyone's circle can't be deleted">
  <CircleOverviewPlayground name="General" emoji="💬" joinPolicy="everyone">
    <CircleSettingsOverview slug={SLUG} />
  </CircleOverviewPlayground>
</Story>

<Story name="External circle, connected">
  <CircleOverviewPlayground
    external
    name="Slack QA"
    visibility="private"
    connection={STORY_HOST_POPULATED}
  >
    <CircleSettingsOverview slug={SLUG} />
  </CircleOverviewPlayground>
</Story>

<Story name="External circle, not connected yet">
  <CircleOverviewPlayground external name="Launch partners" emoji="🚀">
    <CircleSettingsOverview slug={SLUG} />
  </CircleOverviewPlayground>
</Story>

<Story name="External circle as a member">
  <CircleOverviewPlayground
    external
    name="Slack QA"
    connection={STORY_HOST_POPULATED}
    admin={false}
  >
    <CircleSettingsOverview slug={SLUG} />
  </CircleOverviewPlayground>
</Story>

<Story name="Member view">
  <CircleIntegrationsPlayground admin={false}>
    <CircleSettingsOverview slug={SLUG} />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Overview loading">
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="overview" />
  </div>
</Story>

<Story name="Overview loading as member">
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="overview" canManage={false} />
  </div>
</Story>

<Story name="Overview loading in a chat circle as member">
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="overview" canManage={false} chatEnabled circle={CHAT_CIRCLE} />
  </div>
</Story>

<Story name="Overview loading in an external chat circle">
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="overview" chatEnabled circle={EXTERNAL_CHAT_CIRCLE} />
  </div>
</Story>

<Story name="Emoji loading">
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="emoji" />
  </div>
</Story>

<Story name="Notifications">
  <CircleNotificationsPlayground member={{ notificationMode: "relevant" }}>
    <CircleSettingsNotifications slug={SLUG} />
  </CircleNotificationsPlayground>
</Story>

<Story name="Notifications with app streams">
  <CircleNotificationsPlayground member={{ notificationMode: "relevant" }} streams={STREAMS}>
    <CircleSettingsNotifications slug={SLUG} />
  </CircleNotificationsPlayground>
</Story>

<Story name="Notifications muted">
  <CircleNotificationsPlayground member={{ notificationMode: "all", mutedUntil: MUTED_UNTIL }}>
    <CircleSettingsNotifications slug={SLUG} />
  </CircleNotificationsPlayground>
</Story>

<Story name="Notifications error">
  <CircleNotificationsPlayground member="error">
    <CircleSettingsNotifications slug={SLUG} />
  </CircleNotificationsPlayground>
</Story>

<Story name="Notifications loading">
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="notifications" />
  </div>
</Story>

<Story name="Notifications loading in a chat circle">
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="notifications" chatEnabled circle={CHAT_CIRCLE} />
  </div>
</Story>

<Story name="Overview with fifty or more members">
  <CircleOverviewPlayground otherMemberCount={50}>
    <CircleSettingsOverview slug={SLUG} />
  </CircleOverviewPlayground>
</Story>
