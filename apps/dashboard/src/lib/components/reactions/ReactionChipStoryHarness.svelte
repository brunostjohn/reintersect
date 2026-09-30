<script lang="ts">
  import type { ReactionActor, ReactionGroup } from "$lib/components/reactions/reactionActors";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import ReactionGroupScope from "$lib/components/reactions/ReactionGroupScope.svelte";
  import { provideTextReactionResolution } from "$lib/components/reactions/textReactionResolution";
  import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji";

  interface Props {
    groups?: readonly ReactionGroup[];
    live?: boolean;
    readOnly?: boolean;
    orphanedKeys?: readonly string[];
  }

  const VIEWER: ReactionActor = {
    id: "reaction-viewer",
    userId: "user-viewer",
    memberId: "member-viewer",
    firstName: "Sam",
    lastName: "Rivera",
    user: {
      id: "user-viewer",
      name: "Sam Rivera",
      firstName: "Sam",
      lastName: "Rivera",
      image: null,
    },
    anchorKeys: [],
    hasWholeReaction: true,
  };

  const { groups = [], live = true, readOnly = false, orphanedKeys = [] }: Props = $props();

  const orphanedKeySet = $derived(new Set(orphanedKeys));

  setContext(AUTH_CTX_KEY, {
    memberId: VIEWER.memberId,
    orgId: "organization-reaction-story",
    userId: VIEWER.userId,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });
  setIsPhoneContext();
  setStoryZero(() => ({ current: undefined, details: UNKNOWN }));
  setCustomEmojiAdapter(makeStoryCustomEmojiAdapter());
  provideTextReactionResolution(() => ({ orphanedKeys: orphanedKeySet }));

  let visibleGroups = $derived(groups.map((group) => ({ ...group, actors: [...group.actors] })));

  const updateGroup = (emoji: string, actors: ReactionActor[]) => {
    visibleGroups = visibleGroups.flatMap((group) => {
      if (group.emoji !== emoji) return [group];
      if (actors.length === 0) return [];

      return [{ ...group, actors }];
    });
  };

  const handleReact = (emoji: string) => {
    const group = visibleGroups.find((candidate) => candidate.emoji === emoji);
    if (!group || group.actors.some((actor) => actor.userId === VIEWER.userId)) return;

    updateGroup(emoji, [...group.actors, VIEWER]);
  };

  const handleUnreact = (emoji: string) => {
    const group = visibleGroups.find((candidate) => candidate.emoji === emoji);
    if (!group) return;

    updateGroup(
      emoji,
      group.actors.filter((actor) => actor.userId !== VIEWER.userId),
    );
  };
</script>

<Tooltip.Provider delayDuration={700}>
  <ReactionGroupScope groups={visibleGroups}>
    <div
      class="flex min-h-16 flex-wrap items-center gap-0 rounded-xl bg-background px-3 py-3 text-foreground"
    >
      {#each visibleGroups as { emoji, actors } (emoji)}
        <ReactionChip
          {emoji}
          {actors}
          {live}
          onReact={readOnly ? undefined : handleReact}
          onUnreact={readOnly ? undefined : handleUnreact}
        />
      {/each}
    </div>
  </ReactionGroupScope>
</Tooltip.Provider>
