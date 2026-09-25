<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, Card } from "@reintersect/ui";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { usePushNotifications } from "$lib/pushNotifications";

  const pushNotifications = usePushNotifications();

  const status = $derived.by(() => {
    if (pushNotifications.isPending || pushNotifications.capability === "checking") {
      return {
        kind: "pending" as const,
        title: m.settings_user_push_checking_title(),
        description: m.settings_user_push_checking_description(),
      };
    }

    if (pushNotifications.capability === "unsupported") {
      return {
        kind: "unsupported" as const,
        title: pushNotifications.isDesktop
          ? m.settings_user_push_desktop_title()
          : m.settings_user_push_unsupported_title(),
        description: pushNotifications.isDesktop
          ? m.settings_user_push_desktop_description()
          : m.settings_user_push_unsupported_description(),
      };
    }

    if (pushNotifications.permission === "denied") {
      return {
        kind: "denied" as const,
        title: m.settings_user_push_denied_title(),
        description: m.settings_user_push_denied_description(),
      };
    }

    if (pushNotifications.isSubscribed) {
      return {
        kind: "subscribed" as const,
        title: m.settings_user_push_subscribed_title(),
        description: m.settings_user_push_subscribed_description(),
      };
    }

    if (pushNotifications.error !== undefined) {
      return {
        kind: "error" as const,
        title: m.settings_user_push_error_title(),
        description: pushNotifications.error ?? m.settings_user_push_error_description(),
      };
    }

    return {
      kind: "disabled" as const,
      title: m.settings_user_push_disabled_title(),
      description: m.settings_user_push_disabled_description(),
    };
  });
</script>

<SettingPartContainer
  title={m.common_labels_notifications()}
  description={m.settings_user_push_description()}
>
  <Card.Root class="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
    <div class="flex min-w-0 flex-1 items-center gap-4">
      <div class="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
        {#if status.kind === "subscribed"}
          <CircleCheck class="size-5 text-green-600 dark:text-green-400" />
        {:else if status.kind === "error" || status.kind === "denied"}
          <TriangleAlert class="size-5 text-amber-600 dark:text-amber-400" />
        {:else}
          <Bell class="size-5" />
        {/if}
      </div>

      <div class="min-w-0 flex-1">
        <p class="font-medium">{status.title}</p>
        <p class="mt-1 text-sm text-muted-foreground">{status.description}</p>
      </div>
    </div>

    <div class="flex shrink-0 justify-end">
      {#if status.kind === "pending"}
        <Button disabled>
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_working()}
        </Button>
      {:else if status.kind === "subscribed"}
        <Button variant="outline" onclick={() => void pushNotifications.disable()}
          >{m.settings_user_push_disable()}</Button
        >
      {:else if status.kind === "denied" || status.kind === "error"}
        <Button variant="outline" onclick={() => void pushNotifications.retry()}
          >{m.common_actions_retry()}</Button
        >
      {:else if status.kind === "disabled"}
        <Button onclick={() => void pushNotifications.enable()}>{m.common_actions_enable()}</Button>
      {/if}
    </div>
  </Card.Root>
</SettingPartContainer>
