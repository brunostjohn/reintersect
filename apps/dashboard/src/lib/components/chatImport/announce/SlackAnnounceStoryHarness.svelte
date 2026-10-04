<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { ChatImportRow } from "$lib/components/chatImport/types";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { useChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
  import { useChatImport } from "$lib/components/chatImport/useChatImport.svelte";
  import AnnouncePanel from "./AnnouncePanel.svelte";

  type StoryZeroState = "loading" | "error" | "ready";

  interface Props {
    row?: ChatImportRow | null;
    zero?: StoryZeroState;
    reviewing?: boolean;
    emailDomain?: string | null;
    seed?: (client: QueryClient) => void;
  }

  const {
    row = null,
    zero = "ready",
    reviewing = false,
    emailDomain = null,
    seed,
  }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });

  const details = () => {
    if (zero === "loading") return UNKNOWN;
    if (zero === "error") return ERRORED;

    return COMPLETE;
  };

  setQueryClientContext(queryClient);
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext("onboardingFlow", {
    canAdvance: true,
    fromSettings: false,
    continue: () => Promise.resolve(),
    skip: () => Promise.resolve(),
    back: () => undefined,
  });
  setStoryZero((queryName) => {
    if (queryName === "chatImports.people") return { current: [], details: details() };
    if (queryName === "orgs.subscriptions") {
      return { current: { status: "active" }, details: details() };
    }
    if (queryName === "orgs.current") {
      return { current: { name: "Acme", emailDomain }, details: details() };
    }

    return { current: zero === "ready" ? row : undefined, details: details() };
  });
  untrack(() => seed?.(queryClient));

  const importState = useChatImport();
  const actions = useChatImportActions();
  const noop = () => undefined;
</script>

<div class="w-full max-w-xl bg-background p-4 text-foreground">
  <AnnouncePanel {importState} {actions} {reviewing} onBack={noop} onContinue={noop} />
</div>
