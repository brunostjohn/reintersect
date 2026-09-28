<script module lang="ts">
  import type { ReplySearchResult } from "$lib/search/types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { fn } from "storybook/test";
  import { resultKey } from "$lib/search/types";
  import PaletteResultRow from "./PaletteResultRow.svelte";
  import PaletteRowStoryFrame from "./PaletteRowStoryFrame.svelte";
  import {
    STORY_ACTION,
    STORY_AGENT_CHAT,
    STORY_APP_POST,
    STORY_APP_REPLY,
    STORY_ASK,
    STORY_CIRCLE,
    STORY_CIRCLE_SETTINGS_ACTION,
    STORY_DECIDED_POST,
    STORY_DECISION,
    STORY_EMPTY_ASK,
    STORY_EXCERPT_FILE,
    STORY_IMAGE_FILE,
    STORY_LINK,
    STORY_MEMBER,
    STORY_PAGE_ACTION,
    STORY_PAGE_MATCH_FILE,
    STORY_PDF_FILE,
    STORY_PLAIN_LINK,
    STORY_POST,
    STORY_PROMOTED_SLACK_MESSAGE,
    STORY_REPLY,
    STORY_SETTINGS_ACTION,
    STORY_SHEET_MATCH_FILE,
    STORY_SLACK_MESSAGE,
  } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/Row",
    component: PaletteResultRow,
    parameters: { layout: "fullscreen" },
  });

  const onSelect = fn();

  const STORY_AGENT_REPLY: ReplySearchResult = {
    ...STORY_REPLY,
    key: resultKey("reply", "reply-agent"),
    id: "reply-agent",
    title: "The deploy gate moved to Thursday, so the checklist needs one more owner.",
    author: { kind: "agent", name: m.common_labels_reintersect(), avatarUrl: null },
    snippet: undefined,
  };
</script>

<Story asChild name="Conversation">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_POST} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Reply">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_REPLY} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Unloaded conversation and reply authors">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={{ ...STORY_POST, author: null }} {onSelect} />
    <PaletteResultRow result={{ ...STORY_REPLY, author: null }} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="App conversation">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_APP_POST} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="App reply">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_APP_REPLY} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Agent reply">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_AGENT_REPLY} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Decided conversation">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_DECIDED_POST} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Slack message">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_SLACK_MESSAGE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Slack thread opened as a conversation">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_PROMOTED_SLACK_MESSAGE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Person">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_MEMBER} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Circle">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CIRCLE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Decision">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_DECISION} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Image file, asset route thumb unreachable without a backend">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_IMAGE_FILE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Document file">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_PDF_FILE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Document file with an extracted excerpt">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_EXCERPT_FILE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Document file matched on a page">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_PAGE_MATCH_FILE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Spreadsheet matched on a sheet">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_SHEET_MATCH_FILE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Link with a stored image">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_LINK} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Link with an unreachable image">
  <PaletteRowStoryFrame>
    <PaletteResultRow
      result={{ ...STORY_LINK, thumbnailUrl: "https://example.invalid/thumb.webp" }}
      {onSelect}
    />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Link without an image or match">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_PLAIN_LINK} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Agent chat">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_AGENT_CHAT} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Create action">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_ACTION} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Page action">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_PAGE_ACTION} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Settings action">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_SETTINGS_ACTION} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Circle settings action">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CIRCLE_SETTINGS_ACTION} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Ask the agent">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_ASK} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="New agent chat">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_EMPTY_ASK} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Ask without a model">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_ASK} {onSelect} askDisabled />
  </PaletteRowStoryFrame>
</Story>
