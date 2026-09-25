<script lang="ts">
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Switch } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { AppStreamAvatar } from "$lib/components/identity";
  import { isRevoked, isSubscribed } from "$lib/components/teams/apps/appConversation";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { appStreamAvatar } from "$lib/identity/actorIdentity";

  interface Props {
    teamId: string;
  }

  const { teamId }: Props = $props();

  const streamsQuery = useZeroQuery(() => queries.appStreams.forCircle({ teamId }));
  const streams = $derived((streamsQuery.current ?? []).filter((stream) => !isRevoked(stream)));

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

  const setSubscribed = (appStreamId: string, subscribed: boolean) => {
    const mutation = subscribed ? subscribe : unsubscribe;

    void mutation.mutate({ appStreamId, id: createId() });
  };
</script>

{#if !streamsQuery.error && streams.length > 0}
  <div class="mt-8 space-y-2">
    <div>
      <h2 class="text-sm font-medium text-muted-foreground">{m.circles_apps_label()}</h2>
      <p class="mt-px text-[13px] text-muted-foreground">
        {m.settings_circle_apps_subscriptions_description()}
      </p>
    </div>
    <ul class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#each streams as stream, index (stream.id)}
        <li
          class={[
            "flex items-center gap-3 px-4 py-3 sm:px-5",
            index > 0 && "border-t border-border/70",
          ]}
        >
          <AppStreamAvatar avatar={appStreamAvatar(stream)} class="size-8 shrink-0" />
          <span class="min-w-0 flex-1 truncate text-sm font-medium">{stream.name}</span>
          <Switch
            class="shrink-0"
            checked={isSubscribed(stream)}
            aria-label={stream.name}
            disabled={isPending(stream.id)}
            onCheckedChange={(subscribed) => setSubscribed(stream.id, subscribed)}
          />
        </li>
      {/each}
    </ul>
  </div>
{/if}
