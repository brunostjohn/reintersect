<script lang="ts">
  import type { StoryPerson, StoryReaction } from "$lib/story/types";
  import AgentReaction from "$lib/components/replica/agent/AgentReaction.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { growRows, revealStyle } from "$lib/components/replica/machine/motion";

  interface Props {
    person: StoryPerson;
    text: string;
    progress: number;
    reactions: readonly StoryReaction[];
    reaction: number;
    compact: boolean;
  }

  const { person, text, progress, reactions, reaction, compact }: Props = $props();
</script>

<div class="grid" style:grid-template-rows={growRows(progress)}>
  <div class={["min-h-0", progress < 1 && "overflow-hidden"]}>
    <div
      class={[
        "isolate mx-auto flex w-full max-w-3xl flex-col items-end gap-2 rounded-2xl pb-12",
        compact ? "px-0" : "px-6",
      ]}
      style={revealStyle({ progress, rise: 8 })}
    >
      <div class="group flex w-full flex-col items-end gap-1">
        <span class="mr-14 flex max-w-[75%] items-center gap-1 text-[11px] text-muted-foreground">
          <span class="min-w-0 truncate">{person.name}</span>
        </span>

        <div class="flex w-full flex-row items-start justify-end gap-2">
          <div
            class="flex min-w-0 max-w-[calc(85%-2rem)] flex-col items-end gap-2 sm:max-w-[calc(75%-2rem)]"
          >
            <div class="rounded-3xl bg-muted px-5 py-2.5 text-primary">
              <p class="leading-[1.5]">{text}</p>
            </div>
          </div>
          <div class="flex max-h-12 items-center self-stretch">
            <Avatar {person} size={24} />
          </div>
        </div>

        {#if reactions.length > 0 && reaction > 0}
          <div class="-mt-1 grid w-full" style:grid-template-rows={growRows(reaction)}>
            <div class="min-h-0">
              <div
                class="ml-auto mr-8 flex min-h-7 max-w-[60%] flex-wrap items-center justify-end gap-0 pt-1"
              >
                {#each reactions as item (item.emoji)}
                  <AgentReaction
                    emoji={item.emoji}
                    count={item.people.length}
                    progress={reaction}
                  />
                {/each}
              </div>
            </div>
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>
