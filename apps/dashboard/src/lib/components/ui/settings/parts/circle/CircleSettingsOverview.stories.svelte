<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleIntegrationsPlayground from "./CircleIntegrationsPlayground.svelte";
  import CircleNotificationsPlayground from "./CircleNotificationsPlayground.svelte";
  import CircleSettingsNotifications from "./CircleSettingsNotifications.svelte";
  import CircleSettingsOverview from "./CircleSettingsOverview.svelte";
  import CircleSettingsSkeleton from "./CircleSettingsSkeleton.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle settings",
    parameters: { layout: "fullscreen" },
  });

  const SLUG = "design-systems";
  const MUTED_UNTIL = Date.now() + 5 * 60 * 60 * 1000;
</script>

<Story name="Overview">
  <CircleIntegrationsPlayground>
    <CircleSettingsOverview slug={SLUG} />
  </CircleIntegrationsPlayground>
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
