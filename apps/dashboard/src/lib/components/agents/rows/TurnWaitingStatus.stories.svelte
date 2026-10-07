<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HarnessStoryFrame from "$lib/components/agents/harness/HarnessStoryFrame.svelte";
  import TurnWaitingStatus from "./TurnWaitingStatus.svelte";
  import { waitingHolders } from "./turnWaitingStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Rows/Waiting status",
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const HOLDERS = waitingHolders("assistant-story");

  const REPLY = "I pushed the fix to PR 1948. I'll wait for CI and report back when it's green.";

  const stop = () => undefined;
</script>

<Story name="One monitor">
  <HarnessStoryFrame
    title="One monitor"
    note="The reply is done but the turn stays open on a monitor. Stop ends the turn; a new message steers it."
  >
    <p class="text-sm leading-relaxed">{REPLY}</p>
    <TurnWaitingStatus holders={HOLDERS.monitor} onStop={stop} class="mt-4" />
  </HarnessStoryFrame>
</Story>

<Story name="Several">
  <HarnessStoryFrame
    title="Several"
    note="Two monitors and a background subagent. The oldest is named and the rest are counted."
  >
    <p class="text-sm leading-relaxed">{REPLY}</p>
    <TurnWaitingStatus holders={HOLDERS.several} onStop={stop} class="mt-4" />
  </HarnessStoryFrame>
</Story>

<Story name="Subagent">
  <HarnessStoryFrame
    title="Subagent"
    note="A background subagent holds the turn, named by its task."
  >
    <p class="text-sm leading-relaxed">{REPLY}</p>
    <TurnWaitingStatus holders={HOLDERS.subagent} onStop={stop} class="mt-4" />
  </HarnessStoryFrame>
</Story>

<Story name="Monitor with no description">
  <HarnessStoryFrame title="Monitor with no description" note="Falls back to a monitor.">
    <p class="text-sm leading-relaxed">{REPLY}</p>
    <TurnWaitingStatus holders={HOLDERS.unnamed} onStop={stop} class="mt-4" />
  </HarnessStoryFrame>
</Story>

<Story name="Read-only viewer">
  <HarnessStoryFrame
    title="Read-only viewer"
    note="Someone who can only read the conversation sees the line without Stop."
  >
    <p class="text-sm leading-relaxed">{REPLY}</p>
    <TurnWaitingStatus holders={HOLDERS.monitor} class="mt-4" />
  </HarnessStoryFrame>
</Story>

<Story name="Not waiting">
  <HarnessStoryFrame
    title="Not waiting"
    note="Nothing holds the turn, so nothing renders under the reply."
  >
    <p class="text-sm leading-relaxed">{REPLY}</p>
    <TurnWaitingStatus holders={[]} onStop={stop} class="mt-4" />
  </HarnessStoryFrame>
</Story>

<Story name="Long description on a phone" globals={PHONE}>
  <HarnessStoryFrame
    title="Long description on a phone"
    note="The label truncates with the full text on hover; Stop stays in reach."
  >
    <p class="text-sm leading-relaxed">{REPLY}</p>
    <TurnWaitingStatus holders={HOLDERS.long} onStop={stop} class="mt-4" />
  </HarnessStoryFrame>
</Story>
