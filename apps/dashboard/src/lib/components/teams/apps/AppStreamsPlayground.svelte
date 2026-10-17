<script lang="ts">
  import { appActivityAt } from "@reintersect/zero/helpers";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import AppStreamsRow from "./AppStreamsRow.svelte";

  interface StoryStream {
    readonly id: string;
    readonly name: string;
    readonly avatarKey: string | null;
    readonly avatarUrl: string | null;
    readonly avatarToolkitSlug: string | null;
    readonly createdAt: number;
    readonly revokedAt: number | null;
    readonly subscriptions:
      | { readonly subscribed: boolean; readonly lastSeenAt: number | null }
      | undefined;
  }

  interface StoryUnseenRow {
    readonly id: string;
    readonly appStreamId: string;
    readonly lastAppActivityAt: number | null;
    readonly counts?: { readonly lastAppEventAt: number | null } | undefined;
  }

  type StoryStreamsState = "loading" | "error" | ReadonlyArray<StoryStream>;

  interface Props {
    frame: string;
    myMembershipCreatedAt: number;
    caption?: string;
    streams?: StoryStreamsState;
    unseen?: ReadonlyArray<StoryUnseenRow>;
  }

  const {
    frame,
    myMembershipCreatedAt,
    caption,
    streams = "loading",
    unseen = [],
  }: Props = $props();

  const streamsView = (state: StoryStreamsState) => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };

    return { current: state, details: COMPLETE };
  };

  const unseenFor = (args: unknown) => {
    const { appStreamId, after } = args as { appStreamId?: string; after: number };

    return unseen.filter(
      (row) =>
        row.appStreamId === appStreamId &&
        (appActivityAt({ counts: row.counts, lastAppActivityAt: row.lastAppActivityAt }) ?? 0) >
          after,
    );
  };

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "appStreams.forCircle") return streamsView(streams);
    if (queryName === "appStreams.unseenConversations")
      return { current: unseenFor(args), details: COMPLETE };

    return { current: undefined, details: UNKNOWN };
  };

  setStoryZero(viewFor);
</script>

<main class="bg-background text-foreground min-h-screen">
  <div class={frame}>
    {#if caption}
      <p class="mb-3 text-xs text-muted-foreground">{caption}</p>
    {/if}

    <AppStreamsRow teamId="team-story" teamSlug="product" {myMembershipCreatedAt} />
  </div>
</main>
