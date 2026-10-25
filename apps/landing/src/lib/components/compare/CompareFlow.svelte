<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RunDisplay } from "$lib/components/replica/types";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import AgentChip from "$lib/components/replica/base/AgentChip.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { CHROME } from "$lib/components/replica/base/chrome";
  import ReintersectAvatar from "$lib/components/replica/base/ReintersectAvatar.svelte";
  import {
    MENTION_CHIP_CLASS,
    MENTION_REST_CLASS,
  } from "$lib/components/replica/chat/MessageBody.svelte";
  import ReplyHint from "$lib/components/replica/machine/ReplyHint.svelte";
  import RunCard from "$lib/components/replica/machine/RunCard.svelte";
  import DecisionCard from "$lib/components/replica/pane/DecisionCard.svelte";
  import PaneStatusEvent from "$lib/components/replica/pane/PaneStatusEvent.svelte";
  import { COMPARE_CONTRAST } from "$lib/copy/compare";
  import { PEOPLE } from "$lib/story/fixtures";
  import CompareRelief from "./CompareRelief.svelte";

  const { decision, request, work, ask, answer } = COMPARE_CONTRAST.reintersect;

  const RUN_DONE: RunDisplay = { status: "done", elapsed: "", beam: 0, age: work.age };

  const HINT = {
    messageId: "compare-ask",
    answer: answer.text,
    sources: [{ glyph: "decision", label: answer.source, target: "compare-decision" }],
  } as const;
</script>

{#snippet row(
  index: number,
  avatar: Snippet,
  name: string,
  time: string,
  body: Snippet,
  agent = false,
)}
  <div class="compare-flow-event flex gap-3 px-4 py-1.5" style:--i={index}>
    {@render avatar()}
    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-2">
        <p class="text-sm font-semibold leading-5">{name}</p>
        {#if agent}
          <AgentChip />
        {/if}
        <p class="text-xs leading-none text-muted-foreground"><time>{time}</time></p>
      </div>
      {@render body()}
    </div>
  </div>
{/snippet}

{#snippet mayaAvatar()}
  <Avatar person={PEOPLE[request.person]} size={32} />
{/snippet}

{#snippet priyaAvatar()}
  <Avatar person={PEOPLE[ask.person]} size={32} />
{/snippet}

{#snippet requestBody()}
  <p class="text-[15px] leading-[1.5]">
    <span class={[MENTION_CHIP_CLASS, MENTION_REST_CLASS]}>
      <ReintersectMark class="size-3.5 shrink-0" />
      <span class="truncate">{CHROME.reintersect}</span>
    </span>
    {request.text}
  </p>
  <CompareRelief text={request.note} />
{/snippet}

{#snippet agentAvatar()}
  <ReintersectAvatar size={32} />
{/snippet}

{#snippet replyBody()}
  <p class="text-[15px] leading-[1.5]">{work.reply.text}</p>
  <div class="compare-flow-event mt-3" style:--i={5}>
    <RunCard run={work} display={RUN_DONE} elapsedMs={0} />
    <CompareRelief text={work.note} />
  </div>
{/snippet}

{#snippet askBody()}
  <p class="text-[15px] leading-[1.5]">{ask.text}</p>
  <ReplyHint hint={HINT} progress={1} class="mt-1" />
  <CompareRelief text={answer.note} />
{/snippet}

<div class="compare-flow">
  <div class="compare-flow-event px-4 py-1.5" style:--i={1}>
    <PaneStatusEvent phase="decided" label={decision.status} time={decision.eventTime} />
    <DecisionCard {decision} expanded={0} provenance={0} class="ms-11 mt-1" />
    <div class="ms-11"><CompareRelief text={decision.note} /></div>
  </div>
  {@render row(2, mayaAvatar, request.name, request.time, requestBody)}
  <div class="compare-flow-event px-4 py-1.5" style:--i={3}>
    <PaneStatusEvent phase="doing" label={work.doing.label} time={work.doing.time} />
  </div>
  {@render row(4, agentAvatar, CHROME.reintersect, work.reply.time, replyBody, true)}
  <div class="compare-flow-event px-4 py-1.5" style:--i={6}>
    <PaneStatusEvent phase="done" label={work.done.label} time={work.done.time} />
  </div>
  {@render row(7, priyaAvatar, ask.name, ask.time, askBody)}
</div>
