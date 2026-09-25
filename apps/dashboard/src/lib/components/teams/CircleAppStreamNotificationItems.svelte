<script lang="ts">
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { AppStreamAvatar } from "$lib/components/identity";
  import { isRevoked, isSubscribed } from "$lib/components/teams/apps/appConversation";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { appStreamAvatar } from "$lib/identity/actorIdentity";

  interface Props {
    teamId: string;
    teamSlug: string;
  }

  const { teamId, teamSlug }: Props = $props();

  const MAX_INLINE_STREAMS = 5;

  const streamsQuery = useZeroQuery(() => queries.appStreams.forCircle({ teamId }));
  const streams = $derived((streamsQuery.current ?? []).filter((stream) => !isRevoked(stream)));
  const subscribedCount = $derived(streams.filter(isSubscribed).length);

  const subscribe = useZeroMutation(() => ({
    errorMessage: m.circles_apps_subscription_update_failed(),
    mutator: mutators.appStream.subscribe,
    key: ({ appStreamId }) => appStreamId,
  }));
  const unsubscribe = useZeroMutation(() => ({
    errorMessage: m.circles_apps_subscription_update_failed(),
    mutator: mutators.appStream.unsubscribe,
    key: ({ appStreamId }) => appStreamId,
  }));

  const isPending = (appStreamId: string) =>
    subscribe.isPendingFor(appStreamId) || unsubscribe.isPendingFor(appStreamId);

  const toggle = (stream: (typeof streams)[number]) => {
    const toggleMutation = isSubscribed(stream) ? unsubscribe : subscribe;

    void toggleMutation.mutate({ appStreamId: stream.id, id: createId() });
  };

  const openSubscriptions = () => {
    void goto(resolve(`/settings/circle/${teamSlug}/notifications`), {
      state: { settingsReturnMeToUrl: page.url.pathname },
    });
  };
</script>

{#if streams.length > 0}
  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Group>
    <DropdownContextMenu.GroupHeading>{m.circles_apps_label()}</DropdownContextMenu.GroupHeading>
    {#if streams.length > MAX_INLINE_STREAMS}
      <DropdownContextMenu.Item onSelect={openSubscriptions}>
        <span class="flex w-full items-center justify-between gap-3">
          <span class="min-w-0 truncate">{m.circles_apps_notifications_choose()}</span>
          <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground">
            {m.circles_apps_notifications_subscribed_count({
              subscribed: subscribedCount,
              total: streams.length,
            })}
          </span>
        </span>
      </DropdownContextMenu.Item>
    {:else}
      {#each streams as stream (stream.id)}
        <DropdownContextMenu.CheckboxItem
          checked={isSubscribed(stream)}
          disabled={isPending(stream.id)}
          textValue={stream.name}
          onCheckedChange={() => toggle(stream)}
        >
          <span class="flex min-w-0 flex-1 items-center gap-2">
            <AppStreamAvatar avatar={appStreamAvatar(stream)} class="size-4" />
            <span class="min-w-0 flex-1 truncate">{stream.name}</span>
          </span>
        </DropdownContextMenu.CheckboxItem>
      {/each}
    {/if}
  </DropdownContextMenu.Group>
{/if}
