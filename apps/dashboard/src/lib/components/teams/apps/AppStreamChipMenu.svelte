<script lang="ts">
  import type { AppStream } from "./types";
  import Bell from "@lucide/svelte/icons/bell";
  import Settings from "@lucide/svelte/icons/settings";
  import { createId } from "@paralleldrive/cuid2";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useZeroMutation } from "$lib/components/zero";
  import { isSubscribed } from "./appConversation";

  interface Props {
    stream: AppStream;
    teamSlug: string;
  }

  const { stream, teamSlug }: Props = $props();

  const SUBSCRIPTION_ERROR = "Couldn't update the subscription.";

  const subscribe = useZeroMutation(() => ({
    mutator: mutators.appStream.subscribe,
    errorMessage: SUBSCRIPTION_ERROR,
  }));
  const unsubscribe = useZeroMutation(() => ({
    mutator: mutators.appStream.unsubscribe,
    errorMessage: SUBSCRIPTION_ERROR,
  }));

  const subscribed = $derived(isSubscribed(stream));

  const toggleSubscription = () => {
    const mutation = subscribed ? unsubscribe : subscribe;

    void mutation.mutate({ appStreamId: stream.id, id: createId() });
  };

  const openSettings = () => {
    void goto(resolve(`/settings/circle/${teamSlug}/apps`), {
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
  Subscribed
</DropdownContextMenu.CheckboxItem>

<DropdownContextMenu.Separator />

<DropdownContextMenu.Item onSelect={openSettings}>
  <Settings class="mr-2 size-4" />
  Settings
</DropdownContextMenu.Item>
