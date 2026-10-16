<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { line, node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Callout",
    component: BlockUiDataStoryHarness,
  });

  const callout = (attrs: Record<string, unknown>, ...body: ReadonlyArray<string>) =>
    node(
      "uiCallout",
      attrs,
      body.map((text) => line(text)),
    );

  const TONES = [
    callout({}, "This block refreshes every five minutes."),
    callout({ tone: "info" }, "Deploys pause automatically during the release freeze."),
    callout({ tone: "success", title: "All checks passed" }, "Ready to merge into main."),
    callout(
      { tone: "warning", title: "Quota almost used" },
      "87% of this month's build minutes are gone.",
    ),
    callout(
      { tone: "danger", title: "Production is degraded" },
      "Checkout errors are above 2%.",
      "The on-call engineer has been paged.",
    ),
  ];

  const NEUTRAL_ICON = [
    callout({ icon: "lightbulb", title: "Tip" }, "Type /deploy to start a rollout."),
    callout(
      { icon: "lock" },
      "A long callout body that wraps across several lines so the icon stays aligned with the first line of text rather than drifting to the middle of the block.",
    ),
  ];

  const LONG_TITLE = [
    callout(
      {
        tone: "warning",
        title: "A callout title long enough to wrap onto a second line and then clamp there",
      },
      "The full title stays reachable from its tooltip.",
    ),
  ];
</script>

<Story name="Tones" args={{ content: TONES }} />
<Story name="Neutral with icon" args={{ content: NEUTRAL_ICON, width: "narrow" }} />
<Story name="Long title" args={{ content: LONG_TITLE, width: "narrow" }} />
<Story name="Dark" args={{ content: TONES, theme: "dark" }} />
