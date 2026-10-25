<script module lang="ts">
  import type { MessageDisplay } from "$lib/components/replica/types";
  import { SETTLED_MESSAGE } from "$lib/components/replica/chat/entries";
  import { PEOPLE, PRODUCT_MESSAGES } from "$lib/story/fixtures";
  import { TYPING_LABEL } from "./content";

  const LUNCH: MessageDisplay = {
    ...SETTLED_MESSAGE,
    reactions: [{ emoji: "🙋", count: 2, progress: 1, reacted: true }],
  };

  const QUESTION: MessageDisplay = {
    ...SETTLED_MESSAGE,
    tag: { progress: 1, phase: "discussing" },
    reactions: [{ emoji: "👀", count: 1, progress: 1 }],
  };
</script>

<script lang="ts">
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import ChatRow from "$lib/components/replica/chat/ChatRow.svelte";
</script>

<div class="flex h-full flex-col justify-end" data-bento-instant>
  <ChatRow message={PRODUCT_MESSAGES.lunch} display={LUNCH} compact elapsedMs={0} viewer="maya" />
  <ChatRow
    message={PRODUCT_MESSAGES.whichSteps}
    display={QUESTION}
    compact
    elapsedMs={0}
    viewer="maya"
  />
  <div class="flex h-10 shrink-0 items-end overflow-hidden pb-0.5 pl-5 pr-4">
    <div class="flex min-w-0 items-center text-xs text-muted-foreground">
      <span class="relative inline-flex shrink-0" data-bento-bob>
        <Avatar person={PEOPLE.leo} size={24} />
      </span>
      <span class="ml-2 min-w-0 whitespace-nowrap">{TYPING_LABEL}</span>
    </div>
  </div>
</div>
