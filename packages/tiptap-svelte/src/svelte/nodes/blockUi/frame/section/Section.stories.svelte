<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    block,
    columns,
    header,
    line,
    node,
    section,
    text,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Frame/Section",
    component: BlockUiStoryHarness,
  });

  const HEADER = header({ title: [text("Deploy api v2.4.0 to production")] });

  const GROUPED = block(
    "Deploy plan with grouped details",
    HEADER,
    line("Awaiting approval from a production owner."),
    section(
      { title: "Rollout" },
      line("25% of traffic for 30 minutes, then 100%."),
      line("Automatic rollback when the error rate passes 1%.", { muted: true }),
    ),
    section({ title: "Owners" }, line("Platform team, on call: Ada.")),
  );

  const COLLAPSED = block(
    "Deploy plan with collapsed history",
    HEADER,
    line("Awaiting approval from a production owner."),
    section(
      { handle: "s:history", title: "History", collapsed: true },
      line("Built from main at 4f1c2e9."),
      line("Promoted to staging 2 hours ago."),
      line("Canary at 25% since 09:12."),
    ),
  );

  const OPEN = block(
    "Deploy plan with an open collapsible section",
    HEADER,
    section(
      { handle: "s:checks", title: "Checks", collapsed: false },
      line("Typecheck passed."),
      line("Unit tests passed."),
    ),
  );

  const UNTITLED = block(
    "Deploy plan with an untitled toggled section",
    HEADER,
    line("The hidden section below opens from a toggle button."),
    section({ handle: "s:reason", collapsed: true }, line("Hidden until toggled.")),
    node("uiActions", undefined, [
      node("uiButton", { buttonType: "toggle", label: "Why?", section: "s:reason" }),
    ]),
  );

  const LONG = block(
    "Section with a long title",
    section(
      {
        title: "Everything that changed between the last two production deploys, by service",
        collapsed: true,
      },
      line("Billing, invoices and the export worker."),
    ),
  );

  const WIDE = block(
    "A collapsible section never grows past the block",
    section(
      { handle: "s:wide", title: "Details", collapsed: false },
      line(
        "feat/review-tab-with-line-comments-and-live-updates-and-a-very-long-branch-name-0f3c9a2",
      ),
      columns(
        [line("Region"), line("iad1", { muted: true })],
        [line("Runtime"), line("Node.js 24", { muted: true })],
      ),
    ),
  );

  const expand = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByText("History"));
    await waitFor(() => expect(canvas.getByText("Canary at 25% since 09:12.")).toBeVisible());
  };
</script>

<Story name="Titled groups" args={{ tree: GROUPED }} />
<Story name="Titled groups, dark" args={{ tree: GROUPED, theme: "dark" }} />
<Story name="Collapsed" args={{ tree: COLLAPSED }} />
<Story name="Collapsed, expanded by a viewer" args={{ tree: COLLAPSED }} play={expand} />
<Story name="Collapsed, dark" args={{ tree: COLLAPSED, theme: "dark" }} />
<Story name="Open and collapsible" args={{ tree: OPEN }} />
<Story name="Untitled toggle target" args={{ tree: UNTITLED }} />
<Story name="Long title, narrow" args={{ tree: LONG, width: "narrow" }} />
<Story name="Wide content, narrow" args={{ tree: WIDE, width: "narrow" }} />
