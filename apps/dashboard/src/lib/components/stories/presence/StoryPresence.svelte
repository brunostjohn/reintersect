<script lang="ts">
  import type { StoryPresenceEntry } from "./storyPresence";
  import { m } from "@reintersect/copy/messages";
  import { BlobatarAvatar, cn, HoverCard, mergeProps } from "@reintersect/ui";
  import { FaceStack } from "$lib/components/circleChat/primitives";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import { STORY_PRESENCE_FACES, STORY_PRESENCE_LISTED, storyPresenceKey } from "./storyPresence";

  interface Props {
    storyId: string;
    entries: ReadonlyArray<StoryPresenceEntry>;
    class?: string;
  }

  const { storyId, entries, class: className }: Props = $props();

  const agentNoun = useAgentNoun();

  let open = $state(false);

  const shown = $derived(entries.slice(0, STORY_PRESENCE_FACES));
  const listed = $derived(entries.slice(0, STORY_PRESENCE_LISTED));
  const unlisted = $derived(entries.length - listed.length);
  const label = $derived(m.stories_page_presence_count({ count: entries.length }));
</script>

{#snippet avatar(entry: StoryPresenceEntry)}
  {#if entry.kind === "agent"}
    <BlobatarAvatar
      id={`story-${storyId}`}
      animate={entry.writing ? "always" : "hover"}
      class="size-full [&_svg]:!size-full"
    />
  {:else}
    <AvatarWrapper memberId={entry.memberId} sizes="20px" class="size-full" />
  {/if}
{/snippet}

{#snippet entryName(entry: StoryPresenceEntry)}
  {#if entry.kind === "agent"}
    {entry.writing
      ? m.stories_page_presence_writing({ agent: agentNoun.title })
      : agentNoun.title}
  {:else}
    {entry.name}
  {/if}
{/snippet}

{#if entries.length > 0}
  <HoverCard.Root bind:open openDelay={300} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child({ props })}
        <button
          {...mergeProps(props, { onclick: () => (open = true) })}
          type="button"
          class={cn(
            "flex h-7 shrink-0 items-center rounded-full px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:h-9",
            className,
          )}
          aria-label={label}
          data-story-presence=""
        >
          <FaceStack
            faces={shown}
            key={storyPresenceKey}
            size="sm"
            overflow={entries.length - shown.length}
          >
            {#snippet face(entry)}
              {@render avatar(entry)}
            {/snippet}
          </FaceStack>
        </button>
      {/snippet}
    </HoverCard.Trigger>
    <HoverCard.Content
      align="end"
      sideOffset={6}
      class="w-56 rounded-xl border-card-foreground/15 bg-primary-foreground p-1 text-primary shadow-lg"
    >
      <p class="m-0 px-2 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">
        {m.stories_page_presence_label()}
      </p>
      <ul class="m-0 flex list-none flex-col p-0">
        {#each listed as entry (storyPresenceKey(entry))}
          <li class="flex h-8 items-center gap-2 px-2 text-[13px]">
            <span class="flex size-5 shrink-0">{@render avatar(entry)}</span>
            <span class="min-w-0 truncate">{@render entryName(entry)}</span>
          </li>
        {/each}
      </ul>
      {#if unlisted > 0}
        <p class="m-0 px-2 pb-1.5 pt-1 text-xs text-muted-foreground" data-story-presence-more="">
          {m.stories_page_presence_more({ count: unlisted })}
        </p>
      {/if}
    </HoverCard.Content>
  </HoverCard.Root>
{/if}
