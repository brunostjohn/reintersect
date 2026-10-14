<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { RadioGroup, Switch } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import {
    ChatNotificationModeSection,
    useCircleChatSettings,
  } from "$lib/components/circleChat/settings";
  import { describeNotificationMute } from "$lib/components/notifications/notificationMuteCopy";
  import { CIRCLE_NOTIFICATION_MODES } from "$lib/components/teams/circleNotificationCopy";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useCircleNotificationMute, useCirclePermissions } from "$lib/hooks";
  import CircleAppStreamSubscriptions from "./CircleAppStreamSubscriptions.svelte";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));
  const circle = $derived(
    !circleQuery.stale && circleQuery.current?.slug === slug ? circleQuery.current : undefined,
  );
  const circlePermissions = useCirclePermissions(() => ({ slug }));
  const memberQuery = circlePermissions.query;
  const member = $derived(
    circle !== undefined && !memberQuery.stale && memberQuery.current?.teamId === circle.id
      ? memberQuery.current
      : undefined,
  );
  const circleChat = useCircleChatSettings(() => slug);
  const circleMute = useCircleNotificationMute(() => ({
    member,
    teamSlug: slug,
  }));
  const updateNotificationMode = useZeroMutation(() => ({
    errorMessage: m.circles_notifications_update_failed(),
    mutator: mutators.teamMember.setNotificationMode,
  }));

  const selectedMode = $derived<TeamNotificationMode>(
    member?.notificationMode === "all" ? "all" : "relevant",
  );
  const muteDescription = $derived(
    circleMute.isMuted
      ? describeNotificationMute(circleMute)
      : m.settings_circle_notifications_mute_description(),
  );

  const setMode = (value: string) => {
    const notificationMode = CIRCLE_NOTIFICATION_MODES.find((mode) => mode.value === value)?.value;
    if (notificationMode === undefined || notificationMode === selectedMode) return;

    void updateNotificationMode.mutate({ teamSlug: slug, notificationMode });
  };
</script>

<CircleSettingsPage
  {slug}
  title={m.common_labels_notifications()}
  description={m.settings_circle_notifications_description()}
>
  {#if member}
    {#if circleChat.state === "chat" && circle && circleChat.notificationMode}
      <ChatNotificationModeSection teamId={circle.id} mode={circleChat.notificationMode} />
    {:else if circleChat.state !== "pending"}
      <div class="space-y-2">
        <h2 id="circle-notification-mode" class="text-sm font-medium text-muted-foreground">
          {m.settings_circle_notifications_mode_heading()}
        </h2>
        <RadioGroup.Root
          value={selectedMode}
          onValueChange={setMode}
          disabled={updateNotificationMode.isPending}
          aria-labelledby="circle-notification-mode"
          class="gap-0 overflow-hidden rounded-xl border border-muted-foreground/20"
        >
          {#each CIRCLE_NOTIFICATION_MODES as mode, index (mode.value)}
            {#if index > 0}
              <div class="border-t border-border/70"></div>
            {/if}
            <label
              for={`circle-notification-mode-${mode.value}`}
              class="flex cursor-pointer items-center gap-4 px-4 py-4 transition-colors active:bg-muted [@media(hover:hover)]:hover:bg-accent/40 sm:px-5"
            >
              <span class="min-w-0 flex-1 select-none">
                <span class="block text-sm font-medium">{mode.title}</span>
                <span class="mt-px block text-[13px] text-muted-foreground"
                  >{mode.description}</span
                >
              </span>
              <RadioGroup.Item
                id={`circle-notification-mode-${mode.value}`}
                value={mode.value}
                class="shrink-0"
              />
            </label>
          {/each}
        </RadioGroup.Root>
      </div>
    {/if}

    <div class="mt-8 overflow-hidden rounded-xl border border-muted-foreground/20">
      <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
        <label for="circle-notification-mute" class="min-w-0 flex-1 cursor-pointer select-none">
          <span class="block text-sm font-medium"
            >{m.settings_circle_notifications_mute_title()}</span
          >
          <span class="mt-px block text-[13px] text-muted-foreground">{muteDescription}</span>
        </label>
        <Switch
          id="circle-notification-mute"
          class="shrink-0"
          checked={circleMute.isMuted}
          disabled={!circleMute.isReady || circleMute.isPending}
          onCheckedChange={(muted) => void circleMute.setMute({ preset: muted ? "indefinite" : null })}
        />
      </div>
    </div>

    {#if circle}
      <CircleAppStreamSubscriptions teamId={circle.id} />
    {/if}
  {:else if !memberQuery.stale && memberQuery.error}
    <div
      class="flex items-center gap-3 rounded-xl border border-muted-foreground/20 px-4 py-4 sm:px-5"
      role="alert"
    >
      <CircleAlert class="size-4 shrink-0 text-destructive" />
      <p class="text-[13px] text-muted-foreground">
        {m.settings_circle_notifications_load_failed()}
      </p>
    </div>
  {/if}
</CircleSettingsPage>
