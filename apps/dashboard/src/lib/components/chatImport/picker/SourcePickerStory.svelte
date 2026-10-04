<script lang="ts">
  import type { ChatImportProvider, ChatImportRow } from "$lib/components/chatImport/types";
  import { untrack } from "svelte";
  import { stepsForFlow } from "$lib/components/onboarding/steps";
  import {
    provideStoryZero,
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
  } from "$lib/components/zero/storyZero";
  import {
    FakeOnboardingFlow,
    provideFakeOnboardingFlow,
  } from "$lib/story/flows/fakeOnboardingFlow.svelte";
  import ImportSourceStep from "./ImportSourceStep.svelte";

  interface Props {
    providers: readonly ChatImportProvider[];
    current?: ChatImportRow | null;
    loadFailed?: boolean;
    fromSettings?: boolean;
  }

  const { providers, current, loadFailed = false, fromSettings = false }: Props = $props();

  const details = $derived.by(() => {
    if (loadFailed) return STORY_ERRORED;
    if (current === undefined) return STORY_UNKNOWN;

    return STORY_COMPLETE;
  });

  provideStoryZero(() => ({ current: current ?? undefined, details }));
  provideFakeOnboardingFlow(
    new FakeOnboardingFlow({
      slug: "import",
      steps: () =>
        stepsForFlow("owner", { omitDomain: false, importProviders: providers, omitTeam: false }),
      fromSettings: untrack(() => fromSettings),
      hasMember: () => true,
      onFinish: () => undefined,
    }),
  );
</script>

<div class="min-h-svh bg-background text-foreground">
  <ImportSourceStep {providers} />
</div>
