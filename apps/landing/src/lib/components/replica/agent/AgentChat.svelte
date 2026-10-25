<script lang="ts">
  import type { AgentChatReveal } from "$lib/components/replica/types";
  import type { StoryConversation, StoryRun } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import AgentChain from "$lib/components/replica/agent/AgentChain.svelte";
  import AgentComposer from "$lib/components/replica/agent/AgentComposer.svelte";
  import AgentTeammate from "$lib/components/replica/agent/AgentTeammate.svelte";
  import AgentTopbar from "$lib/components/replica/agent/AgentTopbar.svelte";
  import StreamedText from "$lib/components/replica/base/StreamedText.svelte";
  import { growRows, revealStyle } from "$lib/components/replica/machine/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import { CONVERSATIONS, PEOPLE } from "$lib/story/fixtures";

  interface Props {
    run: StoryRun;
    reveal: AgentChatReveal;
    chainOpen: number;
    elapsedMs: number;
    compact: boolean;
    conversation?: StoryConversation;
  }

  const {
    run,
    reveal,
    chainOpen,
    elapsedMs,
    compact,
    conversation = CONVERSATIONS.checklist,
  }: Props = $props();

  const rowClass = $derived(
    ["isolate mx-auto flex min-h-2 w-full max-w-3xl flex-col", compact ? "px-0" : "px-6"].join(" "),
  );
  const settled = $derived(reveal.result > 0);
</script>

<div
  class="relative flex h-full w-full flex-col overflow-hidden bg-background"
  data-demo={TARGETS.agentChat}
>
  <AgentTopbar runId={run.id} title={conversation.title} {compact} />

  <div class="relative min-h-0 flex-1">
    <div
      class={[
        "relative flex h-full w-full flex-col justify-end overflow-hidden px-4",
        compact ? "pb-[184px] pt-4" : "pb-[200px] pt-8",
      ]}
    >
      <div class="relative mx-auto h-2 w-full max-w-3xl"></div>

      {#if reveal.opening.elapsedMs > 0}
        <div class={rowClass}>
          <div class="flex-1 break-words pt-2 text-foreground">
            <p class="leading-[1.65]">
              <StreamedText text={run.opening} stream={reveal.opening} />
            </p>
          </div>
        </div>
      {/if}

      {#if reveal.activities.some((activity) => activity > 0)}
        <AgentChain
          activities={run.activities}
          reveals={reveal.activities}
          open={chainOpen}
          {settled}
          {elapsedMs}
          {rowClass}
        />
      {/if}

      <div class="pb-12"></div>

      {#each run.teammateMessages as message, index (message.id)}
        <AgentTeammate
          person={PEOPLE[message.person]}
          text={message.text}
          progress={reveal.teammates[index] ?? 0}
          reactions={message.reactions ?? []}
          reaction={reveal.reaction}
          {compact}
        />
      {/each}

      <div class="grid" style:grid-template-rows={growRows(reveal.result)}>
        <div class={["min-h-0", reveal.result < 1 && "overflow-hidden"]}>
          <div class={rowClass} style={revealStyle({ progress: reveal.result, rise: 6, blur: 2 })}>
            <div
              class="mb-2 mt-6 flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm"
            >
              <Icon id="circle-check-big" size={16} class="mt-0.5 size-4 shrink-0 text-brand-300" />
              <p class="min-w-0">{run.result}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <AgentComposer settings={run.settings} generating={!settled} {compact} />
</div>
