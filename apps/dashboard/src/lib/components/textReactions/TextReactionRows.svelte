<script lang="ts">
  import type { TextReactionGroup, TextReactionPresentation } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { decodeReactionKey } from "@reintersect/effect/schema";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { cn, useIsPhone } from "@reintersect/ui";
  import { Match } from "effect";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import ReactionGroupScope from "$lib/components/reactions/ReactionGroupScope.svelte";
  import AvatarStack from "$lib/components/ui/AvatarStack.svelte";
  import { testIdProps } from "$lib/utils";
  import TextReactionGlyph from "./TextReactionGlyph.svelte";
  import { summarizeReactors } from "./textReactionGroups.ts";

  interface Props {
    group: TextReactionGroup;
    id: string;
    viewerKey: string | undefined;
    presentation?: TextReactionPresentation;
    live?: boolean;
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
  }

  const {
    group,
    id,
    viewerKey,
    presentation = "member",
    live = true,
    onReact,
    onUnreact,
  }: Props = $props();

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

<div class="flex min-w-0 flex-col py-0.5" {...testIdProps(`text-reaction-rows-${id}`)}>
  <ReactionGroupScope groups={group.rows}>
    <div
      class={cn(
        "grid auto-rows-[minmax(1.75rem,auto)] items-center gap-x-2.5 gap-y-1.5 px-1.5",
        presentation === "guest"
          ? "grid-cols-[auto_minmax(0,1fr)]"
          : "grid-cols-[auto_3.5rem_minmax(0,1fr)]",
      )}
    >
      {#each group.rows as row (row.emoji)}
        {@const summary = summarizeReactors({ actors: row.actors, viewerKey })}
        {#if presentation === "guest"}
          <span
            role="img"
            aria-label={m.text_reactions_row_label({ summary, emoji: emojiLabel(row.emoji) })}
            class="flex min-h-7 items-center gap-1.5 rounded-full bg-muted/60 px-2.5"
          >
            <TextReactionGlyph emoji={row.emoji} sizePx={16} />
            <span class="text-xs font-medium tabular-nums text-foreground" aria-hidden="true">
              {row.actors.length}
            </span>
          </span>
        {:else}
          <span class="-m-[3px] flex">
            <ReactionChip emoji={row.emoji} actors={row.actors} {live} {onReact} {onUnreact} />
          </span>
          <AvatarStack
            entries={row.actors}
            label={m.text_reactions_row_label({ summary, emoji: emojiLabel(row.emoji) })}
          />
        {/if}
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
  </ReactionGroupScope>
</div>
