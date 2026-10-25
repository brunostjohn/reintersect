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
    STORY_AGENT_CALL_TURN,
    STORY_AGENT_CHAT,
    STORY_APP_POST,
    STORY_APP_REPLY,
    STORY_ASK,
    STORY_CALL,
    STORY_CALL_CHAT,
    STORY_CALL_SUMMARY_AGREEMENT,
    STORY_CALL_SUMMARY_CLAIM,
    STORY_CALL_SUMMARY_CONCERN,
    STORY_CALL_SUMMARY_FIGURE,
    STORY_CALL_SUMMARY_IDEA,
    STORY_CALL_SUMMARY_LESSON,
    STORY_CALL_SUMMARY_NEXT_STEP,
    STORY_CALL_SUMMARY_OVERVIEW,
    STORY_CALL_SUMMARY_POINT,
    STORY_CALL_SUMMARY_QUESTION,
    STORY_CALL_SUMMARY_QUOTE,
    STORY_CALL_SUMMARY_UPDATE,
    STORY_CALL_TURN,
    STORY_CHAT_MESSAGE,
    STORY_CIRCLE,
    STORY_CIRCLE_SETTINGS_ACTION,
    STORY_DECIDED_POST,
    STORY_DECISION,
    STORY_DERIVED_POST,
    STORY_EMPTY_ASK,
    STORY_EXCERPT_FILE,
    STORY_EXTERNAL_POST,
    STORY_EXTERNAL_REPLY,
    STORY_FILED_CHAT_MESSAGE,
    STORY_IMAGE_FILE,
    STORY_IMPORTED_MESSAGE,
    STORY_LINK,
    STORY_MEANING_CALL_TURN,
    STORY_MEMBER,
    STORY_PAGE_ACTION,
    STORY_PAGE_MATCH_FILE,
    STORY_PDF_FILE,
    STORY_PLAIN_LINK,
    STORY_POST,
    STORY_PROMOTED_IMPORTED_MESSAGE,
    STORY_REPLY,
    STORY_SETTINGS_ACTION,
    STORY_SHEET_MATCH_FILE,
    STORY_UNPLACED_CALL,
    STORY_VOICE_MEMO_MESSAGE,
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

<Story asChild name="Chat message">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CHAT_MESSAGE} {onSelect} />
    <PaletteResultRow result={STORY_FILED_CHAT_MESSAGE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Voice memo message">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_VOICE_MEMO_MESSAGE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Unloaded conversation and reply authors">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={{ ...STORY_POST, author: null }} {onSelect} />
    <PaletteResultRow result={{ ...STORY_REPLY, author: null }} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Conversation derived from chat">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_DERIVED_POST} {onSelect} />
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

<Story asChild name="External conversation from Slack">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_EXTERNAL_POST} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="External reply from a connected workspace">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_EXTERNAL_REPLY} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Decided conversation">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_DECIDED_POST} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Slack message">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_IMPORTED_MESSAGE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Slack thread opened as a conversation">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_PROMOTED_IMPORTED_MESSAGE} {onSelect} />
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

<Story asChild name="Call">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call without its circle or date">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_UNPLACED_CALL} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call transcript turn">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_TURN} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call transcript turn by the agent">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_AGENT_CALL_TURN} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call transcript turn matched by meaning">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_MEANING_CALL_TURN} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call chat message">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_CHAT} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary overview">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_OVERVIEW} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary next step">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_NEXT_STEP} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary note">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_POINT} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary agreement">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_AGREEMENT} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary question">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_QUESTION} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary figure">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_FIGURE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary claim">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_CLAIM} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary concern">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_CONCERN} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary idea">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_IDEA} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary lesson">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_LESSON} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary update">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_UPDATE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Call summary quote">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_CALL_SUMMARY_QUOTE} {onSelect} />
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
