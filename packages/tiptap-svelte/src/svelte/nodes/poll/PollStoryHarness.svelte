<script lang="ts">
  import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
  import { m } from "@reintersect/copy/messages";
  import PollCard from "./PollCard.svelte";
  import PollEditor from "./PollEditor.svelte";
  import { POLL_STORY_ATTRS, POLL_STORY_RESPONSES } from "./storyData";

  interface Props {
    scenario?:
      | "draft"
      | "blank"
      | "validation"
      | "limit"
      | "deadline"
      | "empty"
      | "voted"
      | "closed"
      | "loading"
      | "error"
      | "inactive";
    multiple?: boolean;
    selected?: boolean;
    withoutResponses?: boolean;
    longContent?: boolean;
    narrow?: boolean;
    surface?: "page" | "thread";
  }

  const {
    scenario = "empty",
    multiple = false,
    selected = false,
    withoutResponses = false,
    longContent = false,
    narrow = false,
    surface = "page",
  }: Props = $props();

  let edited = $state<Partial<PollAttrs>>({});
  let chosen = $state<string[] | undefined>();
  const draft = $derived(["draft", "blank", "validation", "limit", "deadline"].includes(scenario));
  const attrs = $derived.by((): PollAttrs => {
    const base = { ...POLL_STORY_ATTRS, allowMultiple: multiple, published: !draft };
    if (scenario === "blank")
      return {
        ...base,
        question: "",
        options: base.options.slice(0, 2).map((option) => ({ ...option, label: "" })),
        ...edited,
      };
    if (scenario === "validation")
      return {
        ...base,
        question: "",
        options: base.options.slice(0, 2).map((option) => ({ ...option, label: "Monday" })),
        ...edited,
      };
    if (scenario === "limit")
      return {
        ...base,
        options: Array.from({ length: 20 }, (_, index) => ({
          id: `option-${index}`,
          label: `Team ${index + 1}`,
        })),
        ...edited,
      };
    if (scenario === "deadline") return { ...base, closesAt: Date.now() + 86_400_000, ...edited };
    if (longContent)
      return {
        ...base,
        question:
          "Which part of our onboarding should we improve before the next team starts using Reintersect?",
        options: [
          {
            id: "monday",
            label:
              "Finding the conversations and decisions that explain why the team is working on something",
          },
          {
            id: "wednesday",
            label: "Inviting teammates and helping them respond to their first conversation",
          },
          { id: "friday", label: "Connecting the tools the team already uses every day" },
        ],
        ...edited,
      };
    return { ...base, ...edited };
  });
  const teammates = $derived(
    !withoutResponses && ["voted", "closed", "inactive"].includes(scenario)
      ? POLL_STORY_RESPONSES
      : [],
  );
  const selection = $derived(
    chosen ?? (selected ? ["monday", ...(multiple ? ["friday"] : [])] : []),
  );
  const votes = $derived([
    ...teammates,
    ...selection.map((optionId) => ({ memberId: "viewer", name: "You", optionId })),
  ]);
</script>

<div
  class="w-full bg-background p-4 text-foreground"
  class:max-w-xl={!narrow}
  class:max-w-sm={narrow}
>
  <div
    class={surface === "thread"
      ? "rounded-xl border-x bg-muted/50 px-4 py-1 [--thread-edge:color-mix(in_srgb,theme(colors.card.foreground)_15%,transparent)] [--thread-rule:color-mix(in_srgb,theme(colors.card.foreground)_10%,transparent)] [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]"
      : undefined}
  >
    {#if draft}
      <PollEditor {attrs} onChange={(change) => edited = { ...edited, ...change }} />
    {:else}
      <PollCard
        snapshot={{ attrs, votes, closed: scenario === "closed", isAuthor: scenario === "inactive", memberId: "viewer" }}
        memberId="viewer"
        interactive={scenario !== "inactive"}
        loading={scenario === "loading"}
        error={scenario === "error" ? m.editor_poll_failed() : undefined}
        onSelect={(ids) => chosen = ids}
      />
    {/if}
  </div>
</div>
