<script lang="ts">
  import type { AppStream } from "./types";
  import Bell from "@lucide/svelte/icons/bell";
  import Settings from "@lucide/svelte/icons/settings";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useZeroMutation } from "$lib/components/zero";
  import { useCirclePermissions } from "$lib/hooks";
  import { isSubscribed } from "./appConversation";

  interface Props {
    stream: AppStream;
    teamSlug: string;
  }

  const { stream, teamSlug }: Props = $props();

  const subscribe = useZeroMutation(() => ({
    mutator: mutators.appStream.subscribe,
    errorMessage: m.circles_apps_subscription_update_failed(),
  }));
  const unsubscribe = useZeroMutation(() => ({
    mutator: mutators.appStream.unsubscribe,
    errorMessage: m.circles_apps_subscription_update_failed(),
  }));

  const permissions = useCirclePermissions(() => ({ slug: teamSlug }));
  const canManage = $derived(permissions.hasRole(["owner", "admin"]));

  const subscribed = $derived(isSubscribed(stream));

  const toggleSubscription = () => {
    const mutation = subscribed ? unsubscribe : subscribe;

    void mutation.mutate({ appStreamId: stream.id, id: createId() });
  };

  const openSettings = () => {
    void goto(resolve(`/settings/circle/${teamSlug}/webhooks`), {
      state: { settingsReturnMeToUrl: page.url.pathname },
    });
  };
</script>

<DropdownContextMenu.CheckboxItem
  checked={subscribed}
  disabled={subscribe.isPending || unsubscribe.isPending}
  onCheckedChange={toggleSubscription}
>
  <Bell class="mr-2 size-4" />
  {m.circles_apps_chip_menu_subscribed()}
</DropdownContextMenu.CheckboxItem>

{#if canManage && stream.appInstallId === null}
  <DropdownContextMenu.Separator />

  <DropdownContextMenu.Item onSelect={openSettings}>
    <Settings class="mr-2 size-4" />
    {m.common_labels_settings()}
  </DropdownContextMenu.Item>
{/if}
