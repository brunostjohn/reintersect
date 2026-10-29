<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { circleStoryGate } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import StoryDocumentPlayground from "./StoryDocumentPlayground.svelte";
  import StoryDocumentProviders from "./StoryDocumentProviders.svelte";
  import StoryTypingContext from "./StoryTypingContext.svelte";
  import StoryTypingLine from "./StoryTypingLine.svelte";
  import {
    DESIGN_GATE,
    DOCUMENT_WORKSPACE,
    GATED_BLOCK_IDS,
    GATED_DOCUMENT,
    GRACE_GATE,
    ONLY_YOU_GATE,
  } from "./storyDocumentFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Document/Typing context",
    component: StoryTypingContext,
    parameters: { layout: "fullscreen" },
  });

  const LIGHT = { darkMode: { current: "light" } };

  const UNLABELLED_GATE = circleStoryGate("team-unknown");

  const DESIGN_LINE = m.stories_document_typing_circle({ circle: "Design" });
</script>

<Story
  name="Everyone"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        m.stories_document_typing_everyone({ workspace: DOCUMENT_WORKSPACE }),
      ),
    ).toBeVisible();
  }}
>
  <StoryDocumentProviders>
    <StoryTypingLine gate={null} visible workspaceName={DOCUMENT_WORKSPACE} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Circle"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(DESIGN_LINE)).toBeVisible();
  }}
>
  <StoryDocumentProviders>
    <StoryTypingLine gate={DESIGN_GATE} visible workspaceName={DOCUMENT_WORKSPACE} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Pair"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(m.stories_document_typing_pair({ person: "Grace" })),
    ).toBeVisible();
  }}
>
  <StoryDocumentProviders>
    <StoryTypingLine gate={GRACE_GATE} visible workspaceName={DOCUMENT_WORKSPACE} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Only you"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(m.stories_document_typing_member()),
    ).toBeVisible();
  }}
>
  <StoryDocumentProviders>
    <StoryTypingLine gate={ONLY_YOU_GATE} visible workspaceName={DOCUMENT_WORKSPACE} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Gate label unknown"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(m.stories_document_typing_private()),
    ).toBeVisible();
  }}
>
  <StoryDocumentProviders>
    <StoryTypingLine gate={UNLABELLED_GATE} visible workspaceName={DOCUMENT_WORKSPACE} />
  </StoryDocumentProviders>
</Story>

<Story name="Hidden without focus">
  <StoryDocumentProviders>
    <StoryTypingLine gate={DESIGN_GATE} visible={false} workspaceName={DOCUMENT_WORKSPACE} />
  </StoryDocumentProviders>
</Story>

<Story name="Every kind, light" parameters={LIGHT}>
  <StoryDocumentProviders>
    <div class="flex flex-col gap-3">
      <StoryTypingLine gate={null} visible workspaceName={DOCUMENT_WORKSPACE} />
      <StoryTypingLine gate={DESIGN_GATE} visible workspaceName={DOCUMENT_WORKSPACE} />
      <StoryTypingLine gate={GRACE_GATE} visible workspaceName={DOCUMENT_WORKSPACE} />
      <StoryTypingLine gate={ONLY_YOU_GATE} visible workspaceName={DOCUMENT_WORKSPACE} />
    </div>
  </StoryDocumentProviders>
</Story>

<Story name="Live editor, everyone">
  <StoryDocumentProviders>
    <StoryDocumentPlayground content={GATED_DOCUMENT} caretBlockId={GATED_BLOCK_IDS.everyone} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Live editor, private section"
  play={async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(DESIGN_LINE),
    ).toBeInTheDocument();
  }}
>
  <StoryDocumentProviders>
    <StoryDocumentPlayground content={GATED_DOCUMENT} caretBlockId={GATED_BLOCK_IDS.circle} />
  </StoryDocumentProviders>
</Story>

<Story name="Live editor, private sentence">
  <StoryDocumentProviders>
    <StoryDocumentPlayground content={GATED_DOCUMENT} caretBlockId={GATED_BLOCK_IDS.pair} />
  </StoryDocumentProviders>
</Story>

<Story name="Live editor, circle story audience">
  <StoryDocumentProviders>
    <StoryDocumentPlayground
      content={GATED_DOCUMENT}
      caretBlockId={GATED_BLOCK_IDS.everyone}
      audienceGate={DESIGN_GATE}
    />
  </StoryDocumentProviders>
</Story>
