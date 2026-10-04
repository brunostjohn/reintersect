<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { ChatImportRow } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import DiscordWizard from "$lib/components/chatImport/discord/wizard/DiscordWizard.svelte";
  import {
    FakeOnboardingFlow,
    provideFakeOnboardingFlow,
  } from "$lib/story/flows/fakeOnboardingFlow.svelte";

  type StoryZeroState = "loading" | "error" | "ready";

  interface Props {
    row?: ChatImportRow | null;
    zero?: StoryZeroState;
    requested?: string | null;
    failureParam?: string | null;
  }

  const { row = null, zero = "ready", requested = null, failureParam = null }: Props = $props();

  const noop = () => undefined;

  const details = () => {
    if (zero === "loading") return UNKNOWN;
    if (zero === "error") return ERRORED;

    return COMPLETE;
  };

  setQueryClientContext(new QueryClient({ defaultOptions: { mutations: { retry: false } } }));
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  provideFakeOnboardingFlow(
    new FakeOnboardingFlow({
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
      onFinish: noop,
    }),
  );
  setStoryZero(() => ({ current: zero === "ready" ? row : undefined, details: details() }));
</script>

<div class="min-h-[720px] bg-background text-foreground">
  <DiscordWizard
    enabled
    {requested}
    {failureParam}
    handoff={null}
    returnTo="/onboarding/discord"
    onStep={noop}
    onClearParams={noop}
  />
</div>
