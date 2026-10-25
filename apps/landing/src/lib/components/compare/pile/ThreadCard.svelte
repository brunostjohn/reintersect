<script lang="ts">
  import type { PersonId } from "$lib/story/types";
  import SlackDefaultAvatar from "$lib/components/compare/SlackDefaultAvatar.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { COMPARE_CONTRAST } from "$lib/copy/compare";
  import { PEOPLE } from "$lib/story/fixtures";
  import PileCard from "./PileCard.svelte";

  interface Props {
    index: number;
  }

  const { index }: Props = $props();

  const { thread } = COMPARE_CONTRAST.slack;
</script>

{#snippet avatar(person: PersonId)}
  {#if person === "priya"}
    <SlackDefaultAvatar size={28} />
  {:else}
    <Avatar person={PEOPLE[person]} size={28} class="compare-slack-avatar" />
  {/if}
{/snippet}

{#snippet message(person: PersonId, name: string, time: string, text: string)}
  <div class="flex gap-2">
    {@render avatar(person)}
    <div class="min-w-0">
      <div class="flex items-center gap-2">
        <p class="text-[13px] font-bold leading-4">{name}</p>
        <p class="text-[11px] leading-none text-muted-foreground">{time}</p>
      </div>
      <p class="text-[13px] leading-[1.4]">{text}</p>
    </div>
  </div>
{/snippet}

<PileCard item="thread" {index}>
  <div class="flex items-baseline gap-2 border-b border-border/70 px-3 py-2">
    <span class="text-[14px] font-bold">{thread.title}</span>
    <span class="text-[12px] text-muted-foreground">{thread.channel}</span>
  </div>
  <div class="px-3 pb-3 pt-2.5">
    {@render message("priya", thread.ask.name, thread.ask.time, thread.ask.text)}
    <div class="my-2 flex items-center gap-2 text-[11px] text-muted-foreground">
      {thread.count}
      <span class="h-px flex-1 bg-border"></span>
    </div>
    <ul class="grid gap-2">
      {#each thread.replies as reply (reply.id)}
        <li>{@render message(reply.person, reply.name, reply.time, reply.text)}</li>
      {/each}
    </ul>
  </div>
</PileCard>
