<script lang="ts">
  import type { StoryDoItAnswer } from "$lib/components/calls/stories/liveFixtures";
  import type { CallDoIt, CallEcho, CallNudgeOutcome } from "$lib/components/calls/types";
  import { Button, setIsPhoneContext } from "@reintersect/ui";
  import { nextEcho } from "$lib/components/calls/echo/echoFixtures";
  import { storyDoIt } from "$lib/components/calls/stories/liveFixtures";
  import CallEchoLine from "./CallEchoLine.svelte";
  import { EchoPresenter } from "./echoPresenter.svelte";
  import LiveStoryStage from "./LiveStoryStage.svelte";

  interface Props {
    echo?: CallEcho;
    queue?: boolean;
    width?: number;
    nudge?: CallNudgeOutcome | "hang";
    doIt?: StoryDoItAnswer;
    doIts?: readonly CallDoIt[];
    doItBlocked?: boolean;
  }

  const {
    echo,
    queue = false,
    width = 720,
    nudge = "sent",
    doIt = "started",
    doIts = [],
    doItBlocked = false,
  }: Props = $props();

  let echoes = $state.raw<readonly CallEcho[]>([]);

  const presenter = new EchoPresenter({ echoes: () => echoes });
  const noop = () => undefined;

  const onnudge = () =>
    nudge === "hang" ? new Promise<CallNudgeOutcome>(noop) : Promise.resolve(nudge);

  const addEcho = () => {
    echoes = [nextEcho(echoes.length), ...echoes];
  };

  setIsPhoneContext();
</script>

<div style:width="{width}px" class="max-w-full">
  <LiveStoryStage class="h-72">
    {#if queue}
      <CallEchoLine
        echo={presenter.current}
        onopen={noop}
        onhold={presenter.hold}
        onrelease={presenter.release}
      />
    {:else}
      <CallEchoLine
        echo={echo ?? null}
        onopen={noop}
        onhold={noop}
        onrelease={noop}
        {onnudge}
        {doIts}
        ondoit={storyDoIt(doIt)}
        {doItBlocked}
      />
    {/if}

    {#snippet below()}
      {#if queue}
        <div class="flex items-center justify-center gap-3 text-[13px] text-muted-foreground">
          <Button variant="outline" size="sm" class="h-7" onclick={addEcho}>Add an echo</Button>
          <span class="tabular-nums">{presenter.queuedCount} waiting</span>
        </div>
      {/if}
    {/snippet}
  </LiveStoryStage>
</div>
