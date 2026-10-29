<script module lang="ts">
  import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
  import type { StoryGateChoice } from "#svelte/nodes/story/types.ts";

  export type GatePickerStoryHarnessState = "populated" | "loading" | "error" | "empty";

  const pending = (status: "loading" | "error"): ReactiveQuery<ReadonlyArray<StoryGateChoice>> => ({
    current: undefined,
    status,
    stale: false,
    error: status === "error" ? new Error("offline") : undefined,
    details: { source: "static" },
  });
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { setStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
  import { GATE_CHOICES } from "#svelte/nodes/story/affordanceFixtures.ts";
  import { storyGateChipText } from "#svelte/nodes/story/gateCopy.ts";
  import { STORY_FIXTURE_GATE_LABELS } from "#svelte/nodes/story/storiesFixtures.ts";
  import GatePicker from "./GatePicker.svelte";

  interface Props {
    result?: GatePickerStoryHarnessState;
  }

  const { result = "populated" }: Props = $props();

  let picked = $state("");

  const choicesFor = (query: string) => {
    const current = untrack(() => result);

    if (current === "loading" || current === "error") return pending(current);
    if (current === "empty") return settledQuery<ReadonlyArray<StoryGateChoice>>([]);

    return settledQuery(
      GATE_CHOICES.filter(({ label }) =>
        storyGateChipText(label).toLowerCase().includes(query.toLowerCase()),
      ),
    );
  };

  setStoryEditorAdapter({
    storyId: "story-mobile-launch",
    audienceLabel: "Acme",
    useGateLabel: (gate) => settledQuery(STORY_FIXTURE_GATE_LABELS[gate()]),
    agentNoun: {
      lower: "agent",
      lowerPlural: "agents",
      title: "Agent",
      titlePlural: "Agents",
      indefinite: "an agent",
    },
    narrowGate: () => undefined,
    useGateChoices: (query) => ({
      get current() {
        return choicesFor(query()).current;
      },
      get status() {
        return choicesFor(query()).status;
      },
      stale: false,
      get error() {
        return choicesFor(query()).error;
      },
      details: { source: "static" },
    }),
  });
</script>

<div class="flex min-h-80 flex-col items-start gap-3 bg-background p-6 text-foreground">
  <GatePicker
    onPick={(choice) => (picked = `Made private: ${choice.gate}`)}
    onCancel={() => (picked = "Cancelled")}
  />
  <p role="status" class="m-0 text-xs text-muted-foreground">{picked || "Nothing picked yet"}</p>
</div>
