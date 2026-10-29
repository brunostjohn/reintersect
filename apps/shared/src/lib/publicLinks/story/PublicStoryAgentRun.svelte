<script lang="ts">
  import type { PublicStoryAgentRunWire } from "./types";
  import { m } from "@reintersect/copy/messages";
  import BlobatarAvatar from "@reintersect/ui/components/BlobatarAvatar";
  import { Array, Match, Option } from "effect";
  import { SvelteSet } from "svelte/reactivity";
  import ChatMarkdown from "$lib/publicLinks/chat/ChatMarkdown.svelte";
  import { chatBlocks } from "$lib/publicLinks/chat/chatBlocks";
  import PublicChatPrompt from "$lib/publicLinks/chat/PublicChatPrompt.svelte";
  import PublicChatSteps from "$lib/publicLinks/chat/PublicChatSteps.svelte";

  interface Props {
    run: PublicStoryAgentRunWire;
  }

  const { run }: Props = $props();

  const openSteps = new SvelteSet<string>();

  const place = $derived(run.title.trim() || m.common_labels_untitled_conversation());
  const agent = $derived(
    Match.value(run.agent.harness).pipe(
      Match.when("claudeCode", () => m.public_links_viewer_harness_claude_code()),
      Match.when("codex", () => m.public_links_viewer_harness_codex()),
      Match.orElse(() => run.agent.name),
    ),
  );
  const multiParticipant = $derived(
    Array.dedupe(
      Array.filterMap(run.turns, (turn) =>
        turn._tag === "user" ? Option.some(turn.author.id) : Option.none(),
      ),
    ).length > 1,
  );

  const toggleSteps = (key: string, open: boolean) => {
    if (open) openSteps.add(key);
    else openSteps.delete(key);
  };
</script>

<section
  class="flex min-w-0 flex-col gap-3"
  aria-label={m.stories_document_message_run_label({ place })}
  data-testid="public-story-agent-run"
>
  <p
    class="flex h-5 min-w-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground"
    aria-hidden="true"
  >
    <BlobatarAvatar id={run.agent.seed} class="size-4 shrink-0" />
    <span class="min-w-0 truncate font-medium">{place}</span>
    <span class="shrink-0 text-muted-foreground/60">·</span>
    <span class="shrink-0">{agent}</span>
  </p>
  <div class="flex min-w-0 flex-col gap-6">
    {#each run.turns as turn (turn.id)}
      {#if turn._tag === "user"}
        <PublicChatPrompt {turn} showAuthor={multiParticipant} />
      {:else}
        <div class="flex min-w-0 flex-col gap-4" data-chat-answer>
          {#each chatBlocks(turn.parts) as block, index (index)}
            {#if block._tag === "text"}
              <ChatMarkdown content={block.markdown} />
            {:else}
              {@const key = `${turn.id}:${index}`}
              <PublicChatSteps
                run={block}
                open={openSteps.has(key)}
                onToggle={(open) => toggleSteps(key, open)}
              />
            {/if}
          {/each}
        </div>
      {/if}
    {/each}
  </div>
</section>
