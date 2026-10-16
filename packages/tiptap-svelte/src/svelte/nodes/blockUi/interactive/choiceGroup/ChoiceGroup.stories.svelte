<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import BlockUiInteractiveStoryHarness from "#svelte/nodes/blockUi/interactive/stories/BlockUiInteractiveStoryHarness.svelte";
  import { STORY_VIEWER } from "#svelte/nodes/blockUi/interactive/stories/storyBackend.svelte.ts";
  import {
    GATE_TALLIES,
    HUGE_COUNTS,
    INTEGRATION_RESULTS,
    LABEL_CHIPS,
    LONG_CHOICES,
    POLL_TALLIES,
    pollTree,
    RELEASE_GATE,
    SEGMENTED_TOO_MANY,
  } from "#svelte/nodes/blockUi/interactive/stories/storyChoiceTrees.ts";
  import {
    ADA,
    ALAN,
    anonymousTally,
    KATHERINE,
    LINUS,
    tally,
  } from "#svelte/nodes/blockUi/interactive/stories/storyTrees.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Interactive/ChoiceGroup",
    component: BlockUiInteractiveStoryHarness,
  });

  const POLL = pollTree({});
  const VOTED_TALLIES = [
    tally("slot", "monday", [STORY_VIEWER, ADA, ALAN, KATHERINE, LINUS]),
    ...POLL_TALLIES.slice(1),
  ];
  const VOTED = [{ input: "slot", value: ["monday"] }];
  const ANONYMOUS_TALLIES = [
    anonymousTally("slot", "monday", 7),
    anonymousTally("slot", "wednesday", 3),
    anonymousTally("slot", "friday", 1),
  ];

  const vote =
    (name: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await userEvent.click(within(canvasElement).getByText(name));
    };
</script>

<Story name="Poll, no responses yet" args={{ tree: POLL }} />
<Story name="Poll with responses" args={{ tree: POLL, tallies: POLL_TALLIES }} />
<Story
  name="Poll, you responded"
  args={{ tree: POLL, tallies: VOTED_TALLIES, viewerValues: VOTED }}
/>
<Story
  name="Optimistic vote"
  args={{ tree: POLL, tallies: POLL_TALLIES }}
  play={vote("Friday afternoon")}
/>
<Story
  name="Multiple answers"
  args={{ tree: pollTree({ multiple: true }), tallies: POLL_TALLIES }}
/>
<Story
  name="Anonymous counts only"
  args={{ tree: pollTree({ anonymous: true }), tallies: ANONYMOUS_TALLIES }}
/>
<Story
  name="Closed with a winner"
  args={{ tree: POLL, tallies: VOTED_TALLIES, viewerValues: VOTED, final: true }}
/>
<Story name="Loading results" args={{ tree: POLL, talliesLoading: true }} />
<Story name="Segmented release gate" args={{ tree: RELEASE_GATE, tallies: GATE_TALLIES }} />
<Story name="Shared chips" args={{ tree: LABEL_CHIPS }} />
<Story
  name="Shared chips, change failed"
  args={{ tree: LABEL_CHIPS, dispatch: "failed" }}
  play={vote("regression")}
/>
<Story name="Results from the app" args={{ tree: INTEGRATION_RESULTS }} />
<Story name="Segmented falls back to a list" args={{ tree: SEGMENTED_TOO_MANY }} />
<Story name="Huge counts stay compact" args={{ tree: HUGE_COUNTS, width: "tiny" }} />
<Story
  name="Long content, narrow"
  args={{ tree: LONG_CHOICES, width: "narrow", tallies: [tally("focus", "context", [ADA])] }}
/>
<Story name="Static with results" args={{ tree: POLL, tallies: POLL_TALLIES, mode: "static" }} />
<Story name="Static share page" args={{ tree: POLL, mode: "static", adapters: false }} />
<Story
  name="Cannot act"
  args={{ tree: POLL, tallies: VOTED_TALLIES, viewerValues: VOTED, mode: "cannot-act" }}
/>
<Story
  name="Reply thread surface"
  args={{ tree: POLL, tallies: VOTED_TALLIES, viewerValues: VOTED, surface: "thread" }}
/>
