<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { CommandStoryScenario } from "./commandStoryFixtures";
  import { setIntegrationSlashAdapter, setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { onMount, untrack } from "svelte";
  import { commandLabel } from "$lib/components/circleChat/apps/invocations/appInvocationText";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { AppCommandForm } from "./appCommandForm.svelte";
  import ChatCommandForm from "./ChatCommandForm.svelte";
  import ChatComposerActions from "./ChatComposerActions.svelte";
  import {
    STORY_COMMAND_VALUES,
    storyCommandMentions,
    storyCommandPick,
    storyCommandSearch,
  } from "./commandStoryFixtures";
  import {
    COMPOSER_FOCUSED_CLASS,
    COMPOSER_SECTION_CLASS,
    COMPOSER_SHELL_CLASS,
    COMPOSER_SURFACE_CLASS,
  } from "./composerSurface";

  interface Props {
    scenario: CommandStoryScenario;
    theme?: StoryTheme;
  }

  const { scenario, theme }: Props = $props();

  const storyScenario = untrack(() => scenario);
  const form = new AppCommandForm(
    storyCommandPick(storyScenario),
    STORY_COMMAND_VALUES[storyScenario],
  );

  let view = $state<ReturnType<typeof ChatCommandForm>>();
  let ran = $state(0);
  let cancelled = $state(false);

  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setMentionAdapter(storyCommandMentions);
  setIntegrationSlashAdapter(storyCommandSearch);

  if (storyScenario === "rejected") {
    form.reject({ message: "Acme Deploys can't use that value for env.", option: "env" });
  }
  if (storyScenario === "optional") form.add("notify");

  onMount(() => view?.focus());

  const noop = () => undefined;
</script>

<PrimitiveStoryFrame {theme}>
  <div class="flex min-h-[70dvh] flex-col justify-end rounded-xl border border-border/70">
    <p class="px-4 pb-2 text-xs text-muted-foreground" role="status">
      {cancelled ? "Back to plain text" : `Runs: ${ran}`}
    </p>
    <section class={COMPOSER_SECTION_CLASS}>
      <div class={cn(COMPOSER_SHELL_CLASS, COMPOSER_SURFACE_CLASS, COMPOSER_FOCUSED_CLASS)}>
        <ChatCommandForm
          bind:this={view}
          {form}
          onRun={() => {
            ran += 1;
          }}
          onCancel={() => {
            cancelled = true;
          }}
        />
        <ChatComposerActions
          teamId={null}
          readyToSend={false}
          blockHint={false}
          onAttach={noop}
          onPickEmoji={noop}
          onPickGif={() => false}
          onSend={noop}
          command={{
            label: commandLabel(form.pick.command.name),
            problem: form.problem?.message,
            pending: false,
            onRun: () => {
              ran += 1;
            },
          }}
        />
      </div>
    </section>
  </div>
</PrimitiveStoryFrame>
