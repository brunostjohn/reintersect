import type { PublicLinkWire } from "$lib/publicLinks/types";
import type { PublicStoryBlockWire, PublicStoryLinkWire } from "./types";
import { m } from "@reintersect/copy/messages";
import { PUBLIC_STORY_QUOTE_NODE } from "@reintersect/effect/types/publicLink";
import { Array } from "effect";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import PublicLinkViewHost from "$lib/publicLinks/PublicLinkViewHost.test.svelte";
import { PUBLIC_STORY_STORY_FIXTURES } from "$lib/publicLinks/publicStoryStoryFixture";

const page = vi.hoisted(() => {
  const token = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  return {
    url: new URL(`https://shared.reintersect.com/story/${token}`),
    params: { kind: "story", token },
  };
});

vi.mock("$app/state", () => ({ page }));

const { story, untitled, runDropped, empty, media, agentRun, callQuotes, memos } =
  PUBLIC_STORY_STORY_FIXTURES;

const renderBody = (link: PublicLinkWire) =>
  render(PublicLinkViewHost, { props: { link } }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

const textOf = (html: string) =>
  html
    .replaceAll(/<[^>]*>/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim();

const headingOf = (body: string) => textOf(/<h1[^>]*>([\s\S]*?)<\/h1>/u.exec(body)?.[1] ?? "");

const testId = (id: string) => `data-testid="${id}"`;

const count = (body: string, marker: string) => body.split(marker).length - 1;

const FROZEN_IDS = Array.flatMap(story.payload.blocks, (block) =>
  block._tag === "conversations" || block._tag === "decisions"
    ? Array.map(block.items, ({ id }) => id)
    : [],
);

const paragraph = (words: string) => ({
  type: "paragraph",
  content: [{ type: "text", text: words }],
});

const BESIDE_GONE_QUOTE = {
  _tag: "prose",
  id: "block_beside_gone_quote",
  region: "body",
  machine: false,
  content: {
    type: "doc",
    content: [
      paragraph("We hold the launch until review clears."),
      {
        type: PUBLIC_STORY_QUOTE_NODE,
        attrs: { kind: "message", author: null, place: null, at: null },
        content: [{ type: "image", attrs: { id: "filegone", src: "filegone" } }],
      },
    ],
  },
} satisfies PublicStoryBlockWire;

const goneQuote = {
  ...story,
  payload: { ...story.payload, blocks: [BESIDE_GONE_QUOTE] },
} satisfies PublicStoryLinkWire;

describe("public story view on the server", () => {
  it("renders the header, the document in order and every block the snapshot carries", () => {
    const body = renderBody(story);

    expect(headingOf(body)).toBe("🚀 Mobile app launch");
    expect(body).toContain(testId("public-story-stands"));
    expect(body).toContain('data-phase="doing"');
    expect(body).toContain(testId("public-conversation-faces"));
    expect(count(body, testId("public-story-region"))).toBe(2);
    expect(textOf(body)).toContain(m.editor_stories_region_now());
    expect(textOf(body)).toContain(m.editor_stories_region_history());
    expect(count(body, testId("public-story-run"))).toBe(1);
    expect(count(body, testId("connect-viewer-chat-row"))).toBe(3);
    expect(body).toContain(testId("connect-viewer-chat-day"));
    expect(body).toContain(testId("public-story-agent-run"));
    expect(body).toContain("data-chat-prompt");
    expect(count(body, testId("public-story-quote"))).toBe(2);
    expect(body).toContain('data-kind="message"');
    expect(body).toContain('data-kind="call"');
    expect(count(body, testId("public-story-conversation"))).toBe(3);
    expect(count(body, testId("public-story-decision"))).toBe(2);
    expect(body).toContain("Build 214 is up on TestFlight.");
    expect(body).toContain("Review usually takes two days for an update like this.");
  });

  it("shows nothing the snapshot doesn't carry", () => {
    const body = renderBody(story);

    expect(Array.filter(FROZEN_IDS, (id) => body.includes(id))).toEqual([]);
    expect(body).not.toContain(m.stories_document_message_run_open());
    expect(body).not.toContain(m.stories_document_live_activity_title());
    expect(body).not.toContain(m.stories_document_live_settled_title());
    expect(body).not.toContain(testId("public-conversation-people"));
    expect(body).not.toContain(testId("connect-viewer-composer-slot"));
    expect(body).not.toContain(testId("connect-viewer-chat-card"));
    expect(body).not.toContain("<video");
    expect(body).not.toContain("<audio");
    expect(body).not.toContain("mux-player");
  });

  it("mutes what Reintersect wrote and leaves a person's words as they are", () => {
    const body = renderBody(story);
    const [machine, human] = Array.partition(
      body.split(testId("public-story-prose")).slice(1),
      (block) => !block.startsWith(' data-machine-text=""'),
    );

    expect(machine).toHaveLength(8);
    expect(human).toHaveLength(3);
  });

  it("names an untitled story and leaves out what it doesn't have", () => {
    const body = renderBody(untitled);

    expect(headingOf(body)).toBe(m.stories_untitled());
    expect(body).not.toContain(testId("public-story-emoji"));
    expect(body).not.toContain(testId("public-story-stands"));
    expect(body).not.toContain(testId("public-conversation-faces"));
    expect(body).toContain('data-phase="discussing"');
  });

  it("still reads through when a message run and the quote that cited it are gone", () => {
    const body = renderBody(runDropped);

    expect(body).not.toContain(testId("public-story-run"));
    expect(body).not.toContain("Build 214 is up on TestFlight.");
    expect(count(body, testId("public-story-quote"))).toBe(1);
    expect(count(body, testId("public-story-region"))).toBe(2);
  });

  it("keeps a person's paragraph and drops only the quote beside it that's gone", () => {
    const body = renderBody(goneQuote);

    expect(count(body, testId("public-story-prose"))).toBe(1);
    expect(body).not.toContain(`${testId("public-story-prose")} data-machine-text`);
    expect(textOf(body)).toContain("We hold the launch until review clears.");
    expect(body).not.toContain(testId("public-story-quote"));
    expect(body).not.toContain("<blockquote");
    expect(body).not.toContain("filegone");
  });

  it("draws only the header when nothing in the story is left to show", () => {
    const body = renderBody(empty);

    expect(body).toContain(testId("public-story-header"));
    expect(body).not.toContain(testId("public-story-document"));
  });

  it("keeps the files that are still shared and leaves a deleted one out", () => {
    const body = renderBody(media);

    expect(body).toContain("release-checklist.pdf");
    expect(body).not.toContain("filegone");
    expect(body).not.toContain("deleted.png");
    expect(body).toContain(testId("connect-viewer-chat-tray"));
    expect(body).not.toContain("<video");
  });

  it("frames an agent chat run with its title and agent", () => {
    const body = renderBody(agentRun);

    expect(body).toContain(
      `aria-label="${m.stories_document_message_run_label({ place: "Store listing copy" })}"`,
    );
    expect(textOf(body)).toContain(m.public_links_viewer_harness_claude_code());
    expect(body).toContain("Draft the App Store description for the 1.0 launch.");
  });

  it("shows call and video quotes as the words that were said, with no player", () => {
    const body = renderBody(callQuotes);
    const text = textOf(body);

    expect(count(body, testId("public-story-quote"))).toBe(4);
    expect(body).toContain('data-kind="callMessage"');
    expect(body).toContain('data-kind="callSummary"');
    expect(body).toContain('data-kind="video"');
    expect(text).toContain(m.public_links_viewer_call());
    expect(text).toContain(m.editor_quote_call_message_source({ name: "Dev Patel" }));
    expect(text).toContain(m.editor_quote_call_summary_source_untitled());
    expect(text).toContain(m.public_links_viewer_video());
    expect(body).toMatch(/<strong[^>]*>Theo Park: <\/strong>/u);
    expect(text).toContain("Theo Park: Review usually takes two days");
    expect(body).not.toContain("<video");
    expect(body).not.toContain("<audio");
  });

  it("quotes a voice memo's lines under its message, speaker by speaker, with no player", () => {
    const body = renderBody(memos);
    const text = textOf(body);

    expect(count(body, testId("connect-viewer-chat-row"))).toBe(2);
    expect(count(body, testId("public-story-memo"))).toBe(1);
    expect(count(body, testId("public-story-memo-turn"))).toBe(4);
    expect(text).toContain(m.editor_voice_memo());
    expect(text).toContain(
      "Theo Park Quick one before Thursday's review call. Apple flagged the push permission copy, so the build waits.",
    );
    expect(text).toContain(
      `${m.voice_memos_voice_probably({ name: "Sam Lee" })} I can send them the revised copy tonight.`,
    );
    expect(text).toContain("Voice 3 And support needs the help article before the 30th.");
    expect(text).toContain("Voice memo (0:42)");
    expect(body).not.toContain("<audio");
    expect(body).not.toContain("<video");
  });
});
