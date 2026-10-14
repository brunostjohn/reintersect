<script lang="ts">
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton, Switch } from "@reintersect/ui";
  import { usePushNotifications } from "$lib/pushNotifications";

  const pushNotifications = usePushNotifications();

  const view = $derived.by(() => {
    if (pushNotifications.isDesktop) return "desktop";
    if (pushNotifications.capability === "unsupported") return "unsupported";
    if (pushNotifications.capability === "checking") return "checking";
    if (pushNotifications.operation === "reconciling") return "checking";
    if (pushNotifications.permission === "denied") return "blocked";
    if (pushNotifications.error !== undefined && !pushNotifications.isPending) return "error";

    return "switch";
  });
  const checked = $derived.by(() => {
    if (pushNotifications.operation === "enabling") return true;
    if (pushNotifications.operation === "disabling") return false;

    return pushNotifications.isSubscribed;
  });
  const hint = $derived.by(() => {
    if (view === "desktop") return m.settings_user_push_desktop_hint();
    if (view === "unsupported") return m.settings_user_push_unsupported_hint();
    if (view === "blocked") return m.settings_user_push_blocked_hint();
    if (view === "error") return m.settings_user_push_error_hint();
    if (checked) return m.settings_user_push_on_hint();

    return m.settings_user_push_off_hint();
  });

  const toggle = (next: boolean) => {
    if (next) {
      pushNotifications.enable();
      return;
    }

    pushNotifications.disable();
  };
</script>

<div
  class="overflow-hidden rounded-xl border border-muted-foreground/20"
  data-push-notifications={view}
>
  <div class="flex items-center gap-4 px-4 py-4 @sm:px-5">
    <label for="push-notifications-switch" class="min-w-0 flex-1 select-none">
      <span class="flex items-center gap-1.5 text-sm font-medium">
        {#if view === "blocked"}
          <TriangleAlert
            class="size-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
        {/if}
        {m.settings_user_push_title()}
      </span>
      {#if view === "checking"}
        <span class="mt-px block text-[13px] leading-5" aria-hidden="true">
          <Skeleton class="inline-block h-3 w-56 max-w-full align-middle" />
        </span>
        <span class="sr-only">{m.settings_user_push_checking_hint()}</span>
      {:else}
        <span class="mt-px block text-pretty text-[13px] text-muted-foreground">{hint}</span>
      {/if}
    </label>

    {#if view === "checking"}
      <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
    {:else if view === "switch"}
      <Switch
        id="push-notifications-switch"
        class="shrink-0"
        {checked}
        disabled={pushNotifications.isPending}
        onCheckedChange={toggle}
      />
    {:else if view === "blocked"}
      <Button
        variant="ghost"
        size="sm"
        class="h-8 shrink-0 text-[13px]"
        onclick={() => pushNotifications.retry()}
      >
        {m.settings_user_push_check_again()}
      </Button>
    {:else if view === "error"}
      <Button
        variant="ghost"
        size="sm"
        class="h-8 shrink-0 text-[13px]"
        onclick={() => pushNotifications.retry()}
      >
        {m.common_actions_try_again()}
      </Button>
    {/if}
  </div>
</div>
