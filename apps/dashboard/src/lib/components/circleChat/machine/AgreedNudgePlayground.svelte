<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { NudgeStoryState } from "./machineStoryFixtures";
  import { Button } from "@reintersect/ui";
  import { Array, Option, Schema } from "effect";
  import { SvelteSet } from "svelte/reactivity";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { CONVERSATION_SCENARIO } from "$lib/components/circleChat/chat/chatScenarioFixtures";
  import CircleChatComposer from "$lib/components/circleChat/composer/CircleChatComposer.svelte";
  import AgreedNudgeCard from "./AgreedNudgeCard.svelte";
  import MachineStoryRows from "./MachineStoryRows.svelte";
  import {
    MACHINE_STORY_TEAM,
    MACHINE_STORY_VIEWER,
    nudgeIds,
    nudgeView,
  } from "./machineStoryFixtures";

  interface Props {
    variant?: NudgeStoryState;
    failConfirm?: boolean;
    replay?: boolean;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const {
    variant = "one",
    failConfirm = false,
    replay = false,
    theme,
    width = "main",
  }: Props = $props();

  const PostArgs = Schema.Struct({ postId: Schema.String });

  const DECISION_LANDS_MS = 2400;

  const hidden = new SvelteSet<string>();
  const writing = new SvelteSet<string>();

  let parked = $state(false);

  const toggleParked = () => {
    parked = !parked;
    writing.clear();

    for (const id of nudgeIds(variant)) {
      if (parked) hidden.add(id);
      else hidden.delete(id);
    }
  };

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName === "circleChat.confirmAgreed" && failConfirm) {
      return Promise.reject(new Error("The decision pipeline is offline"));
    }

    const target = Schema.decodeUnknownOption(PostArgs)(args);

    if (Option.isSome(target) && mutatorName === "circleChat.dismissAgreed") {
      hidden.add(target.value.postId);
    }
    if (Option.isSome(target) && mutatorName === "circleChat.confirmAgreed") {
      const { postId } = target.value;

      writing.add(postId);

      if (replay) setTimeout(() => hidden.add(postId), DECISION_LANDS_MS);
    }

    return Promise.resolve();
  };
</script>

<ChatStoryProvider
  viewFor={nudgeView({ variant, hidden, writing })}
  {mutate}
  memberId={MACHINE_STORY_VIEWER}
  team={MACHINE_STORY_TEAM}
  composer
  {theme}
  {width}
>
  <div
    class="relative mx-auto flex h-[560px] w-full max-w-3xl flex-col justify-end overflow-hidden rounded-lg border border-border/70"
    data-agreed-nudge-story={variant}
  >
    {#if replay}
      <Button
        variant="outline"
        size="sm"
        class="absolute right-3 top-3 z-10"
        onclick={toggleParked}
        data-agreed-replay=""
      >
        <!-- i18n-ignore: storybook playground -->
        {parked ? "Bring the nudge back" : "Send the nudge away"}
      </Button>
    {/if}

    <div class="min-h-0 overflow-hidden">
      <MachineStoryRows rows={Array.takeRight(CONVERSATION_SCENARIO.rows, 4)} />
    </div>

    <div class="shrink-0 bg-background">
      <AgreedNudgeCard teamId={MACHINE_STORY_TEAM.id} />
      <CircleChatComposer
        teamId={MACHINE_STORY_TEAM.id}
        circleName="Launch"
        circleEmoji="🚀"
        replyTarget={null}
      />
    </div>
  </div>
</ChatStoryProvider>
