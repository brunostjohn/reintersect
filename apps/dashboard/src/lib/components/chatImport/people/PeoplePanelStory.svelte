<script lang="ts">
  import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { useChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
  import { useChatImport } from "$lib/components/chatImport/useChatImport.svelte";
  import PeoplePanel from "./PeoplePanel.svelte";

  type StoryPeopleState = "loading" | "error" | "populated";

  interface Props {
    people?: readonly ChatImportPersonRow[];
    state?: StoryPeopleState;
    reviewing?: boolean;
  }

  const { people = [], state = "populated", reviewing = false }: Props = $props();

  const ZERO_MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const STORY_IMPORT = {
    id: "import-story",
    wizardStep: untrack(() => (reviewing ? "announce" : "people")),
    personCount: 17,
    sourceWorkspaceName: "Acme",
    groups: [],
    channels: [],
    exportParts: [],
  };

  const peopleView = () => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };

    return { current: people, details: COMPLETE };
  };

  setStoryZero((queryName) => {
    if (queryName === "chatImports.current") return { current: STORY_IMPORT, details: COMPLETE };
    if (queryName === "chatImports.people") return peopleView();

    return { current: undefined, details: COMPLETE };
  });

  setContext(ZERO_MUTATION_REPORTER_KEY, () => undefined);
  setContext("onboardingFlow", { canAdvance: true });
  setIsPhoneContext();

  const importState = useChatImport();
  const actions = useChatImportActions();
</script>

<div class="w-full max-w-2xl bg-background p-4 text-foreground">
  <PeoplePanel
    {importState}
    {actions}
    {reviewing}
    onBack={() => undefined}
    onContinue={() => undefined}
  />
</div>
