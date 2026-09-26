<script lang="ts">
  import type { TextReactionGroup, TextReactionTarget } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { decodeReactionKey } from "@reintersect/effect/schema";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { cn, useIsPhone } from "@reintersect/ui";
  import { Match } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import AvatarStack from "$lib/components/ui/AvatarStack.svelte";
  import { testIdProps } from "$lib/utils";
  import { summarizeReactors } from "./textReactionGroups.ts";

  interface Props {
    group: TextReactionGroup;
    target: TextReactionTarget;
    live?: boolean;
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
  }

  const { group, target, live = true, onReact, onUnreact }: Props = $props();

  const auth = useAuthContext();
  const isPhone = useIsPhone();
  const customEmojiAdapter = useOptionalCustomEmojiAdapter();

  const emojiLabel = (emoji: string) =>
    Match.value(decodeReactionKey(emoji)).pipe(
      Match.tag("unicode", () => emoji),
      Match.tag("custom", ({ customEmojiId }) => {
        const record = customEmojiAdapter?.byId(customEmojiId);

        return record ? `:${record.name}:` : m.composer_reaction_unavailable_custom_emoji();
      }),
      Match.exhaustive,
    );
</script>

<div class="flex min-w-0 flex-col py-0.5" {...testIdProps(`text-reaction-rows-${target.id}`)}>
  <div
    class={cn(
      "grid auto-rows-[minmax(1.75rem,auto)] grid-cols-[auto_3.5rem_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 px-1.5",
    )}
  >
    {#each group.rows as row (row.emoji)}
      {@const summary = summarizeReactors({ actors: row.actors, viewerUserId: auth.userId })}
      <span class="-m-[3px] flex">
        <ReactionChip
          emoji={row.emoji}
          actors={row.actors}
          {live}
          hideTooltipOnPhone
          {onReact}
          {onUnreact}
        />
      </span>
      <AvatarStack
        entries={row.actors}
        label={m.text_reactions_row_label({ summary, emoji: emojiLabel(row.emoji) })}
      />
      <span
        class={cn(
          "min-w-0 text-[13px] leading-5 text-muted-foreground",
          isPhone.current ? "line-clamp-2" : "truncate",
        )}
        aria-hidden="true"
      >
        {summary}
      </span>
    {/each}
  </div>
</div>
