<script module lang="ts">
  import type { ViewAuthor, ViewDecision, ViewResources } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect, within } from "storybook/test";
  import ViewerDecision from "./ViewerDecision.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
  import { AARON, CONVERSATION, DECISION, MARA } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const LONG_DECISION: ViewDecision = {
    ...DECISION,
    id: "decision_long",
    title:
      "Ship the eviction fix in 0.25.1 behind a flag, soak it on staging for a full week, then promote it region by region once the replicator holds under the Thursday load test",
  };

  const LONG_OWNERS: ReadonlyArray<ViewAuthor> = [
    MARA,
    AARON,
    { ...MARA, id: "actor_dev", name: "Dev Patel" },
    { ...MARA, id: "actor_lena", name: "Lena Ortiz" },
    { ...AARON, id: "actor_sam", name: "Sam Reyes" },
  ];

  const LONG_PARAGRAPHS = [
    "Rocicorp ships the eviction fix in 0.25.1 behind the replicator.ttlSweep flag, off by default.",
    "We enable the flag on staging first and leave it there for a full week, including the Thursday load test that reproduced the stall.",
    "If staging holds, we promote region by region: eu-west on Monday, us-east on Wednesday, and ap-south the following Monday.",
    "Each promotion waits for a clean overnight sweep. Any stall longer than thirty seconds rolls that region back to 0.24.3 and pauses the rollout.",
    "Rocicorp keeps the old snapshot format readable for two releases so a rollback never needs a resync.",
    "Mara owns the staging soak and the promotion calendar. Aaron owns the fix, the release notes and the rollback runbook.",
  ];

  const LONG_RESOURCES: ViewResources = {
    ...CONVERSATION.resources,
    decisions: {
      [LONG_DECISION.id]: {
        document: {
          type: "doc",
          content: Array.map(LONG_PARAGRAPHS, (text) => ({
            type: "paragraph",
            content: [{ type: "text", text }],
          })),
        },
        title: LONG_DECISION.title,
        status: "current",
        decidedAt: LONG_DECISION.resolvedAt,
        owners: LONG_OWNERS,
      },
    },
  };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Decision",
    component: ViewerDecision,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Decision document with owners"
  play={async ({ canvasElement }) => {
    const decision = within(canvasElement).getByRole("region", { name: "Decision" });
    await expect(decision).toBeVisible();
    await expect(within(decision).getByText(/We enable the flag on staging first/)).toBeVisible();
    await expect(within(decision).getByText("Owned by Mara Quinn, Aaron Boodman")).toBeVisible();
  }}
>
  <ViewerStoryFrame resources={CONVERSATION.resources}>
    <ViewerDecision decision={DECISION} />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Summary while the document is missing"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(DECISION.summary)).toBeVisible();
  }}
>
  <ViewerStoryFrame resources={EMPTY_VIEWER_RESOURCES}>
    <ViewerDecision decision={DECISION} />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Title only">
  <ViewerStoryFrame resources={EMPTY_VIEWER_RESOURCES}>
    <ViewerDecision decision={{ ...DECISION, summary: "" }} />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Page"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(DECISION.title);
    await expect(canvas.queryByRole("heading", { name: "Decision" })).toBeNull();
    await expect(canvas.getByText(/We enable the flag on staging first/)).toBeVisible();
    await expect(canvas.getByText("Owned by Mara Quinn, Aaron Boodman")).toBeVisible();
  }}
>
  <ViewerStoryFrame resources={CONVERSATION.resources}>
    <ViewerDecision decision={DECISION} variant="page" />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Page with subtitle"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = canvas.getByRole("heading", { level: 1 });
    const subtitle = canvas.getByText(
      m.public_links_viewer_decision_from({ title: CONVERSATION.title }),
    );
    await expect(subtitle).toBeVisible();
    await expect(heading.nextElementSibling).toBe(subtitle);
  }}
>
  <ViewerStoryFrame resources={CONVERSATION.resources}>
    <ViewerDecision decision={DECISION} variant="page">
      {#snippet subtitle()}
        {m.public_links_viewer_decision_from({ title: CONVERSATION.title })}
      {/snippet}
    </ViewerDecision>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Page long"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(LONG_DECISION.title);
    await expect(canvas.getByText(/Rocicorp keeps the old snapshot format/)).toBeVisible();
  }}
>
  <ViewerStoryFrame resources={LONG_RESOURCES}>
    <ViewerDecision decision={LONG_DECISION} variant="page" />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Page phone"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const scroller = within(canvasElement).getByTestId("connect-viewer-story-scroller");
    await expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
  }}
>
  <ViewerStoryFrame resources={LONG_RESOURCES}>
    <ViewerDecision decision={LONG_DECISION} variant="page" />
  </ViewerStoryFrame>
</Story>
