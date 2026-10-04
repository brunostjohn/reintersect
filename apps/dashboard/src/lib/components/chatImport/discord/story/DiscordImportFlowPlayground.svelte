<script lang="ts">
  import type { DiscordWizardStep } from "$lib/components/chatImport/discord/types";
  import type { FlowSpeed, SlackStage } from "$lib/story/fakeBackend";
  import type { DiscordScenario } from "./discordPlaythrough";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import { DISCORD_BOT_STEPS } from "$lib/components/chatImport/discord/discordWizardSteps";
  import SlackHomePlayground from "$lib/components/chatImport/story/SlackHomePlayground.svelte";
  import { exportUploads } from "$lib/components/chatImport/upload/exportUploads.svelte";
  import { FlowWorld, SLACK_STAGES } from "$lib/story/fakeBackend";
  import FlowPlaythroughPanel, {
    PLAYTHROUGH_ACTION_CLASS,
  } from "$lib/story/flows/FlowPlaythroughPanel.svelte";
  import FlowStoryProviders from "$lib/story/flows/FlowStoryProviders.svelte";
  import {
    FakeOnboardingFlow,
    provideFakeOnboardingFlow,
  } from "$lib/story/flows/fakeOnboardingFlow.svelte";
  import DiscordWizardPlayground from "./DiscordWizardPlayground.svelte";
  import {
    DISCORD_PLAYTHROUGH_SCREENS,
    discordScenarioOptions,
    discordStageLine,
    htmlDiscordExport,
    sampleDiscordExport,
    sampleDiscordJson,
  } from "./discordPlaythrough";

  interface Props {
    scenario?: DiscordScenario;
    speed?: FlowSpeed;
  }

  const { scenario = "bot", speed = "realistic" }: Props = $props();

  const HOME_STAGES: ReadonlyArray<SlackStage> = ["importing", "done"];

  const storyScenario = untrack(() => scenario);
  const world = new FlowWorld(
    discordScenarioOptions(
      storyScenario,
      untrack(() => speed),
    ),
  );

  let screen = $state<"wizard" | "home">("wizard");
  let initialStep = $state<DiscordWizardStep>();
  let jumpKey = $state(0);

  const flow = new FakeOnboardingFlow({
    slug: "import",
    steps: () => [
      {
        slug: "import",
        index: 0,
        path: "/onboarding/discord",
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

  const importId = $derived(
    world.slack.fields?.status === "active" && world.slack.fields.source === "export"
      ? world.slack.fields.id
      : undefined,
  );
  const currentValue = $derived.by(() => {
    const { fields } = world.slack;

    if (screen === "home") return fields?.status === "completed" ? "done" : "importing";

    return fields?.wizardStep === "done" ? "export" : (fields?.wizardStep ?? "connect");
  });

  const jumpTo = (value: string) => {
    const stage = Option.getOrElse(
      Array.findFirst(SLACK_STAGES, (candidate) => candidate === value),
      (): SlackStage => "connect",
    );
    const step = Array.findFirst(
      DISCORD_BOT_STEPS,
      (candidate) => candidate === stage && !Array.contains(HOME_STAGES, candidate),
    );

    world.jumpTo(stage);
    initialStep = Option.getOrUndefined(step);
    screen = Option.isSome(step) ? "wizard" : "home";
    jumpKey += 1;
  };

  const addFile = (file: File) => {
    if (!importId) return;

    exportUploads.add({
      importId,
      provider: "discord",
      files: [file],
      serverParts: world.slack.parts,
    });
  };
</script>

<FlowStoryProviders {world}>
  <div class="min-h-svh bg-background text-foreground">
    {#key jumpKey}
      {#if screen === "wizard"}
        <DiscordWizardPlayground {world} {initialStep} />
      {:else}
        <SlackHomePlayground workspaceName={world.onboarding.org?.name ?? "Acme"} />
      {/if}
    {/key}
  </div>

  <FlowPlaythroughPanel
    stage={discordStageLine(world)}
    screens={DISCORD_PLAYTHROUGH_SCREENS}
    current={currentValue}
    speed={world.pace.speed}
    onJump={jumpTo}
    onSpeed={(next) => (world.pace.speed = next)}
    onReset={() => jumpTo("connect")}
  >
    {#snippet actions()}
      <button
        type="button"
        class={PLAYTHROUGH_ACTION_CLASS}
        disabled={!importId}
        onclick={() => addFile(sampleDiscordExport(world))}
      >
        <!-- i18n-ignore: storybook playground -->
        Drop in a sample export zip
      </button>
      <button
        type="button"
        class={PLAYTHROUGH_ACTION_CLASS}
        disabled={!importId}
        onclick={() => addFile(sampleDiscordJson())}
      >
        <!-- i18n-ignore: storybook playground -->
        Drop in one channel's .json
      </button>
      <button
        type="button"
        class={PLAYTHROUGH_ACTION_CLASS}
        disabled={!importId}
        onclick={() => addFile(htmlDiscordExport())}
      >
        <!-- i18n-ignore: storybook playground -->
        Drop in an HTML export
      </button>
      {#if screen === "home"}
        <button type="button" class={PLAYTHROUGH_ACTION_CLASS} onclick={() => jumpTo("export")}>
          <!-- i18n-ignore: storybook playground -->
          Back to the wizard
        </button>
      {/if}
    {/snippet}
  </FlowPlaythroughPanel>
</FlowStoryProviders>
