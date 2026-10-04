<script lang="ts">
  import type { SlackStage } from "$lib/story/fakeBackend";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import { FlowWorld } from "$lib/story/fakeBackend";
  import FlowStoryProviders from "$lib/story/flows/FlowStoryProviders.svelte";
  import {
    FakeOnboardingFlow,
    provideFakeOnboardingFlow,
  } from "$lib/story/flows/fakeOnboardingFlow.svelte";
  import ChatArchivePlayground from "./ChatArchivePlayground.svelte";
  import SlackHomePlayground from "./SlackHomePlayground.svelte";
  import SlackWizardPlayground from "./SlackWizardPlayground.svelte";
  import { MAYA, stageScreen, wizardStepFor } from "./storyPlaythrough";

  interface Props {
    stage: SlackStage | "archive";
    label: string;
  }

  const { stage, label }: Props = $props();

  const frameStage = untrack(() => stage);
  const seededStage = frameStage === "archive" ? "done" : frameStage;
  const world = new FlowWorld({ onboarding: MAYA, stage: seededStage });
  const screen = stageScreen(frameStage);
  const circle = Array.findFirst(
    world.slack.circles,
    (candidate) => candidate.slug === "engineering",
  ).pipe(Option.getOrUndefined);

  provideFakeOnboardingFlow(
    new FakeOnboardingFlow({
      slug: "import",
      steps: () => [
        {
          slug: "import",
          index: 0,
          path: "/onboarding/slack",
          required: false,
          label: m.chat_import_picker_step_label(),
        },
      ],
      fromSettings: true,
      hasMember: () => true,
      onFinish: () => undefined,
    }),
  );
</script>

<figure class="flex flex-col gap-2">
  <figcaption class="text-xs font-medium text-muted-foreground">{label}</figcaption>
  <div
    class="relative h-[44rem] w-[42rem] max-w-full overflow-hidden rounded-xl border border-border/70 bg-background [transform:translateZ(0)]"
  >
    <div class="h-full overflow-y-auto">
      <FlowStoryProviders {world} toaster={false}>
        {#if screen === "wizard"}
          <SlackWizardPlayground {world} initialStep={wizardStepFor(seededStage)} />
        {:else if screen === "home"}
          <SlackHomePlayground workspaceName="Acme" />
        {:else if circle}
          <ChatArchivePlayground {circle} />
        {/if}
      </FlowStoryProviders>
    </div>
  </div>
</figure>
