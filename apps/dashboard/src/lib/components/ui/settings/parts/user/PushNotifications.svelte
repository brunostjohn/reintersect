<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { Button, Card } from "@reintersect/ui";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { usePushNotifications } from "$lib/pushNotifications";

  const pushNotifications = usePushNotifications();

  const status = $derived.by(() => {
    if (pushNotifications.isPending || pushNotifications.capability === "checking") {
      return {
        kind: "pending" as const,
        title: "Checking this device",
        description: "Reintersect is checking this browser's notification subscription.",
      };
    }

    if (pushNotifications.capability === "unsupported") {
      return {
        kind: "unsupported" as const,
        title: pushNotifications.isDesktop ? "Managed by the desktop app" : "Not supported",
        description: pushNotifications.isDesktop
          ? "The desktop app delivers notifications directly on this device."
          : "This browser does not support web push notifications.",
      };
    }

    if (pushNotifications.permission === "denied") {
      return {
        kind: "denied" as const,
        title: "Notifications are blocked",
        description:
          "Allow notifications for Reintersect in your browser settings, then retry the check.",
      };
    }

    if (pushNotifications.isSubscribed) {
      return {
        kind: "subscribed" as const,
        title: "Notifications enabled",
        description: "This browser is registered to receive push notifications for your account.",
      };
    }

    if (pushNotifications.error !== undefined) {
      return {
        kind: "error" as const,
        title: "Couldn't synchronize this device",
        description:
          pushNotifications.error ?? "Reintersect could not synchronize this browser right now.",
      };
    }

    return {
      kind: "disabled" as const,
      title: "Notifications disabled",
      description: "Enable push notifications for this browser to hear about new activity.",
    };
  });
</script>

<SettingPartContainer
  title="Notifications"
  description="Control push notifications for this browser. Other devices keep their own setting."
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
          Working…
        </Button>
      {:else if status.kind === "subscribed"}
        <Button variant="outline" onclick={() => void pushNotifications.disable()}>Disable</Button>
      {:else if status.kind === "denied" || status.kind === "error"}
        <Button variant="outline" onclick={() => void pushNotifications.retry()}>Retry</Button>
      {:else if status.kind === "disabled"}
        <Button onclick={() => void pushNotifications.enable()}>Enable</Button>
      {/if}
    </div>
  </Card.Root>
</SettingPartContainer>
