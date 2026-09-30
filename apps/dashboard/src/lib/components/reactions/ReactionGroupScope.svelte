<script lang="ts">
  import type { ReactionGroup } from "$lib/components/reactions/reactionActors";
  import { m } from "@reintersect/copy/messages";
  import { decodeReactionKey } from "@reintersect/effect/schema";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { Drawer, useIsPhone } from "@reintersect/ui";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { type Snippet, setContext, tick } from "svelte";
  import ReactionActorList from "$lib/components/reactions/ReactionActorList.svelte";
  import {
    getReactionLabel,
    REACTION_DETAILS_CONTEXT,
  } from "$lib/components/reactions/reactionDetails";

  interface Props {
    children: Snippet;
    groups: readonly ReactionGroup[];
  }

  const { children, groups }: Props = $props();

  const isPhone = useIsPhone();
  const customEmojiAdapter = useOptionalCustomEmojiAdapter();
  let drawerOpen = $state(false);
  let selectedEmoji = $state("");
  let tabRail: HTMLDivElement | undefined = $state();
  const selectedGroup = $derived(groups.find((group) => group.emoji === selectedEmoji));
  const selectedLabel = $derived(
    selectedEmoji ? getReactionLabel(selectedEmoji, customEmojiAdapter) : "",
  );

  setContext(REACTION_DETAILS_CONTEXT, {
    open: (emoji: string) => {
      selectedEmoji = emoji;
      drawerOpen = true;
      void tick().then(() =>
        tabRail
          ?.querySelector('[aria-pressed="true"]')
          ?.scrollIntoView?.({ block: "nearest", inline: "center" }),
      );
    },
  });
</script>

{@render children()}

{#if isPhone.current}
  <Drawer.Root bind:open={drawerOpen} fixed repositionInputs={false}>
    <Drawer.Content class="flex max-h-[80dvh] min-h-[65dvh] select-none flex-col overflow-hidden">
      <div
        bind:this={tabRail}
        class="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-3 pb-2 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {#each groups as group (group.emoji)}
          {@const key = decodeReactionKey(group.emoji)}
          {@const record = key._tag === "custom" ? customEmojiAdapter?.byId(key.customEmojiId) : undefined}
          <button
            type="button"
            class="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
            class:bg-muted={selectedEmoji === group.emoji}
            aria-label={m.composer_reaction_label({ label: getReactionLabel(group.emoji, customEmojiAdapter), countText: m.composer_reaction_count({ count: group.actors.length }) })}
            aria-pressed={selectedEmoji === group.emoji}
            onclick={() => (selectedEmoji = group.emoji)}
          >
            {#if record}
              <CustomEmojiImage
                src={record.src}
                srcset={record.srcset}
                sizes="24px"
                name={record.name}
                style="--emoji-size: 24px"
                muted={record.deletedAt !== null}
              />
            {:else if key._tag === "custom"}
              <span class="font-mono text-xs text-muted-foreground">:?:</span>
            {:else}
              <span class="text-2xl leading-none" aria-hidden="true">{group.emoji}</span>
            {/if}
            <span class="font-medium text-muted-foreground">{group.actors.length}</span>
          </button>
        {/each}
      </div>
      <Drawer.Header class="pb-2 pt-4 text-left">
        <Drawer.Title
          class="break-all font-mono text-base font-semibold leading-5"
          aria-label={m.composer_reaction_details_title({ label: selectedLabel })}
        >
          {selectedLabel}
        </Drawer.Title>
      </Drawer.Header>
      <div class="min-h-0 overflow-y-auto px-4 pb-6">
        <ReactionActorList actors={selectedGroup?.actors ?? []} emoji={selectedEmoji} />
      </div>
    </Drawer.Content>
  </Drawer.Root>
{/if}
