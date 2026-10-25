<script lang="ts">
  import type { ConversationId } from "$lib/story/types";
  import AgentChip from "$lib/components/replica/base/AgentChip.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { CHROME } from "$lib/components/replica/base/chrome";
  import ReintersectAvatar from "$lib/components/replica/base/ReintersectAvatar.svelte";
  import { openingMessage, plainText } from "$lib/components/replica/pane/messages";
  import { PEOPLE } from "$lib/story/fixtures";

  interface Props {
    conversation: ConversationId;
  }

  const { conversation }: Props = $props();

  const opening = $derived(openingMessage(conversation));
  const person = $derived(
    opening?.author.kind === "person" ? PEOPLE[opening.author.person] : undefined,
  );
</script>

{#if opening}
  <div class="px-4 pb-1 pt-3">
    <div class="flex gap-3">
      <div class="w-8 shrink-0">
        {#if person}
          <Avatar {person} size={32} />
        {:else}
          <ReintersectAvatar size={32} />
        {/if}
      </div>

      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-2">
          <p class="truncate text-sm font-semibold leading-5">
            {person?.name ?? CHROME.reintersect}
          </p>
          {#if !person}
            <AgentChip />
          {/if}
          <p class="shrink-0 text-[0.65rem] leading-none text-muted-foreground sm:text-xs">
            {opening.time}
          </p>
        </div>

        <p class="text-sm leading-[1.65]">{plainText(opening.body)}</p>
      </div>
    </div>
  </div>
{/if}
