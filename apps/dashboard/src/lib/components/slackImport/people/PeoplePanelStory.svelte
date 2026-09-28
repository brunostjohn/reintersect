<script lang="ts">
  import type { SlackImportPersonRow } from "$lib/components/slackImport/types";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { useSlackImportActions } from "$lib/components/slackImport/slackImportActions.svelte";
  import { useSlackImport } from "$lib/components/slackImport/useSlackImport.svelte";
  import PeoplePanel from "./PeoplePanel.svelte";

  type StoryPeopleState = "loading" | "error" | "populated";

  interface Props {
    people?: readonly SlackImportPersonRow[];
    state?: StoryPeopleState;
    reviewing?: boolean;
  }

  const { people = [], state = "populated", reviewing = false }: Props = $props();

  const ZERO_MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const STORY_IMPORT = {
    id: "import-story",
    wizardStep: untrack(() => (reviewing ? "announce" : "people")),
    personCount: 17,
    slackTeamName: "Acme",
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
    if (queryName === "slackImports.current") return { current: STORY_IMPORT, details: COMPLETE };
    if (queryName === "slackImports.people") return peopleView();

    return { current: undefined, details: COMPLETE };
  });

  setContext(ZERO_MUTATION_REPORTER_KEY, () => undefined);
  setContext("onboardingFlow", { canAdvance: true });

  const importState = useSlackImport();
  const actions = useSlackImportActions();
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
