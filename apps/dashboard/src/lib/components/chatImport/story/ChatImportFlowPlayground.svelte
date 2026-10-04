<script lang="ts">
  import type { FlowSpeed, SlackStage } from "$lib/story/fakeBackend";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import { exportUploads } from "$lib/components/chatImport/upload/exportUploads.svelte";
  import { FlowWorld } from "$lib/story/fakeBackend";
  import FlowPlaythroughPanel, {
    PLAYTHROUGH_ACTION_CLASS,
  } from "$lib/story/flows/FlowPlaythroughPanel.svelte";
  import FlowStoryProviders from "$lib/story/flows/FlowStoryProviders.svelte";
  import {
    FakeOnboardingFlow,
    provideFakeOnboardingFlow,
  } from "$lib/story/flows/fakeOnboardingFlow.svelte";
  import ChatArchivePlayground from "./ChatArchivePlayground.svelte";
  import SlackHomePlayground from "./SlackHomePlayground.svelte";
  import SlackWizardPlayground from "./SlackWizardPlayground.svelte";
  import {
    rejectedExportFile,
    SLACK_PLAYTHROUGH_SCREENS,
    type SlackScenario,
    type SlackScreen,
    sampleExportFile,
    scenarioOptions,
    stageLine,
    stageScreen,
    wizardStepFor,
  } from "./storyPlaythrough";

  interface Props {
    scenario?: SlackScenario;
    speed?: FlowSpeed;
  }

  const { scenario = "connect", speed = "realistic" }: Props = $props();

  const CIRCLE_PATH = /^\/circles\/([^/?#]+)/;

  const storyScenario = untrack(() => scenario);
  const world = new FlowWorld(
    scenarioOptions(
      storyScenario,
      untrack(() => speed),
    ),
  );

  let screen = $state<SlackScreen>("wizard");
  let jumpValue = $state("connect");
  let jumpKey = $state(0);
  let archiveSlug = $state("engineering");

  const flow = new FakeOnboardingFlow({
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
    onFinish: () => {
      screen = "home";
    },
  });

  provideFakeOnboardingFlow(flow);

  const archiveCircle = $derived(
    world.slack.circleBySlug(archiveSlug).pipe(
      Option.orElse(() =>
        Array.findFirst(world.slack.circles, (circle) => circle.slug !== "general"),
      ),
      Option.getOrElse(() => world.slack.circles[0]),
    ),
  );
  const importId = $derived(
    world.slack.fields?.status === "active" ? world.slack.fields.id : undefined,
  );
  const currentValue = $derived.by(() => {
    const { fields } = world.slack;

    if (screen === "archive") return "archive";
    if (screen === "home") return fields?.status === "completed" ? "done" : "importing";

    return fields?.wizardStep === "done" ? "export" : (fields?.wizardStep ?? "connect");
  });

  const jumpTo = (value: string) => {
    const stage = (value === "archive" ? "done" : value) as SlackStage;

    jumpValue = value;
    world.jumpTo(stage);
    screen = stageScreen(value === "archive" ? "archive" : stage);
    jumpKey += 1;
  };

  const navigate = (path: string) => {
    const slug = CIRCLE_PATH.exec(path)?.[1];
    if (!slug) return false;

    archiveSlug = slug;
    screen = "archive";

    return true;
  };

  const addFile = (file: File) => {
    if (!importId) return;

    exportUploads.add({
      importId,
      provider: "slack",
      files: [file],
      serverParts: world.slack.parts,
    });
  };
</script>

<FlowStoryProviders {world} onNavigate={navigate}>
  <div class="min-h-svh bg-background text-foreground">
    {#key jumpKey}
      {#if screen === "wizard"}
        <SlackWizardPlayground {world} initialStep={wizardStepFor(jumpValue as SlackStage)} />
      {:else if screen === "home"}
        <SlackHomePlayground workspaceName={world.onboarding.org?.name ?? "Acme"} />
      {:else if archiveCircle}
        <ChatArchivePlayground circle={archiveCircle} />
      {/if}
    {/key}
  </div>

  <FlowPlaythroughPanel
    stage={stageLine(world, screen)}
    screens={SLACK_PLAYTHROUGH_SCREENS}
    current={currentValue}
    speed={world.pace.speed}
    onJump={jumpTo}
    onSpeed={(speed) => (world.pace.speed = speed)}
    onReset={() => jumpTo("connect")}
  >
    {#snippet actions()}
      <button
        type="button"
        class={PLAYTHROUGH_ACTION_CLASS}
        disabled={!importId}
        onclick={() => addFile(sampleExportFile(world))}
      >
        <!-- i18n-ignore: storybook playground -->
        Drop in a sample export
      </button>
      {#if storyScenario === "chaos"}
        <button
          type="button"
          class={PLAYTHROUGH_ACTION_CLASS}
          disabled={!importId}
          onclick={() => addFile(rejectedExportFile())}
        >
          <!-- i18n-ignore: storybook playground -->
          Drop in a zip that is not an export
        </button>
      {/if}
      {#if screen !== "wizard"}
        <button type="button" class={PLAYTHROUGH_ACTION_CLASS} onclick={() => (screen = "home")}>
          <!-- i18n-ignore: storybook playground -->
          Back to Home
        </button>
      {/if}
    {/snippet}
  </FlowPlaythroughPanel>
</FlowStoryProviders>
