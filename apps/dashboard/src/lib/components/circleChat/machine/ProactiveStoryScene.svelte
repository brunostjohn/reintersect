<script lang="ts">
  import type { ChatRow } from "$lib/components/circleChat/types";
  import { setExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { getContext, setContext, untrack } from "svelte";
  import { STORY_MODELS } from "$lib/components/agents/composer/ComposerStoryProvider.svelte";
  import { availableModelsQueryKey } from "$lib/components/agents/composer/modelQueries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { provideZeroEditorData } from "$lib/components/editor/adapters/editorData";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import MachineStoryRows from "./MachineStoryRows.svelte";
  import { resolveProactiveReference } from "./proactiveRichStoryFixtures";

  interface Props {
    rows: ReadonlyArray<ChatRow>;
    run?: "ready" | "fails";
  }

  const { rows, run }: Props = $props();

  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const zero = getContext<object>(ZERO_CONTEXT_KEY);
  const runMode = untrack(() => run);
  const modelsKey = availableModelsQueryKey(auth.userId);

  const failedStart = () => ({
    client: Promise.resolve({
      type: "error" as const,
      error: { type: "app" as const, message: "The run couldn't start" },
    }),
    server: new Promise(() => {}),
  });

  provideZeroEditorData();
  setExternalReferenceAdapter({
    resolve: resolveProactiveReference,
    settingsHref: () => undefined,
    accountSettingsHref: () => undefined,
    scopeKey: () => "workspace-story",
  });

  if (runMode !== undefined) {
    queryClient.setQueryDefaults(modelsKey, { staleTime: Number.POSITIVE_INFINITY, retry: false });
    queryClient.setQueryData(modelsKey, {
      models: STORY_MODELS,
      availableVendors: { AnthropicClaudeCode: true, OpenAICodex: true },
    });
  }
  if (runMode === "fails") setContext(ZERO_CONTEXT_KEY, { ...zero, mutate: failedStart });
</script>

<MachineStoryRows {rows} />
