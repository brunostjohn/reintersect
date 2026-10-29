import type { StoryJsonValue, StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import {
  bulletList,
  gateMark,
  listItem,
  paragraph,
  privateSection,
  storyTestSchema,
  text,
} from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array } from "effect";
import { messageSource, provenance } from "./citationFixtures";
import { citationRefsOf } from "./citations";
import { hiddenInline, SECTION_ANCHOR } from "./testFixtures";

const schema = storyTestSchema();

const TEAM = circleStoryGate("team1");

const APP = "https://app.reintersect.com";

const blockOf = (json: StoryNodeJson) => schema.nodeFromJSON(json);

const callResource = (callId: string, via: StoryJsonValue) => ({
  kind: "resource",
  provider: "reintersect",
  ref: `reintersect:call:${callId}`,
  label: "Launch sync",
  url: `${APP}/calls/${callId}`,
  quote: "We ship Friday",
  via,
});

const messageRun = (source: StoryJsonValue, messageIds: ReadonlyArray<string>) =>
  blockOf({ type: STORY_NODE.messageRun, attrs: { blockId: "m1", source, messageIds } });

const quote = (source: StoryJsonValue) =>
  blockOf({
    type: "quote",
    attrs: { blockId: "q1", source, anchor: null },
    content: [paragraph("q1-body", text("Quoted words"))],
  });

const reference = (provider: string, identifier: string) => ({
  provider,
  identifier,
  url: `${APP}/reference/${identifier}`,
  title: null,
});

describe("citationRefsOf", () => {
  it("maps every provenance message kind to the id space the purge job looks up", () => {
    const block = blockOf(
      paragraph(
        "p1",
        text(
          "Plan",
          provenance(
            messageSource("post", "post1"),
            messageSource("reply", "reply1"),
            messageSource("chat_message", "msg1"),
            messageSource("dm_message", "dm1"),
            messageSource("agent_message", "answer1"),
            messageSource("coding_session", "session1"),
            messageSource("decision", "decision1"),
            messageSource("resolution_note", "decision2"),
          ),
        ),
      ),
    );

    expect(citationRefsOf(block)).toEqual([
      { refKind: "agentMessage", refId: "answer1" },
      { refKind: "chatMessage", refId: "msg1" },
      { refKind: "chatMessage", refId: "reply1" },
      { refKind: "codingSession", refId: "session1" },
      { refKind: "conversation", refId: "post1" },
      { refKind: "decision", refId: "decision1" },
      { refKind: "decision", refId: "decision2" },
      { refKind: "dmMessage", refId: "dm1" },
    ]);
  });

  it("cites a call transcript and the message a resource came through, never the resource", () => {
    const linear = {
      kind: "resource",
      provider: "linear",
      ref: "linear:issue:ENG-1",
      label: "ENG-1",
      url: "https://linear.app/acme/issue/ENG-1",
      quote: "Audit first",
      via: messageSource("dm_message", "dm7"),
    };
    const block = blockOf(
      paragraph(
        "p1",
        text("Ship", provenance(callResource("call1", messageSource("chat_message", "msg2")))),
        text(" after the audit", provenance(linear)),
      ),
    );

    expect(citationRefsOf(block)).toEqual([
      { refKind: "call", refId: "call1" },
      { refKind: "chatMessage", refId: "msg2" },
      { refKind: "dmMessage", refId: "dm7" },
    ]);
  });

  it("cites every message of a run under its source kind", () => {
    expect(
      citationRefsOf(messageRun({ kind: "circle", teamId: "team1" }, ["msg1", "msg2"])),
    ).toEqual([
      { refKind: "chatMessage", refId: "msg1" },
      { refKind: "chatMessage", refId: "msg2" },
    ]);
    expect(
      citationRefsOf(messageRun({ kind: "dm", memberIds: ["alice", "bob"] }, ["dm1"])),
    ).toEqual([{ refKind: "dmMessage", refId: "dm1" }]);
    expect(
      citationRefsOf(messageRun({ kind: "agentChat", conversationId: "conv1" }, ["answer1"])),
    ).toEqual([
      { refKind: "agentChat", refId: "conv1" },
      { refKind: "agentMessage", refId: "answer1" },
    ]);
  });

  it("cites the conversation, reply or call a quote snapshot came from", () => {
    const sources: ReadonlyArray<StoryJsonValue> = [
      { kind: "post", id: "post1" },
      { kind: "reply", id: "reply1" },
      {
        kind: "call",
        id: "call1",
        postId: null,
        fromSeq: 0,
        toSeq: 2,
        startMs: 0,
        spokenAt: null,
      },
      {
        kind: "callSummary",
        id: "call2",
        postId: "post2",
        teamSlug: "launch",
        target: "summary",
      },
      {
        kind: "callMessage",
        id: "callChat1",
        callId: "call3",
        postId: "post3",
        teamSlug: "launch",
        authorName: "Ada",
        sentAt: 1,
      },
      { kind: "video", id: "file1", timeMs: 0, label: null },
    ];

    expect(Array.map(sources, (source) => citationRefsOf(quote(source)))).toEqual([
      [{ refKind: "conversation", refId: "post1" }],
      [{ refKind: "chatMessage", refId: "reply1" }],
      [{ refKind: "call", refId: "call1" }],
      [{ refKind: "call", refId: "call2" }],
      [{ refKind: "call", refId: "call3" }],
      [],
    ]);
  });

  it("cites Reintersect reference cards and inline references, not other providers", () => {
    const card = blockOf({
      type: "referenceBlock",
      attrs: { blockId: "r1", ...reference("reintersect", "post:post1") },
    });
    const otherCard = blockOf({
      type: "referenceBlock",
      attrs: { blockId: "r2", ...reference("linear", "ENG-1") },
    });
    const inline = blockOf(
      paragraph(
        "p1",
        text("See "),
        { type: "externalReference", attrs: reference("reintersect", "message:msg1") },
        { type: "externalReference", attrs: reference("reintersect", "agent:conv1") },
        { type: "externalReference", attrs: reference("reintersect", "decision:decision1") },
        { type: "externalReference", attrs: reference("reintersect", "call:call1") },
        { type: "externalReference", attrs: reference("reintersect", "bogus") },
      ),
    );

    expect(citationRefsOf(card)).toEqual([{ refKind: "conversation", refId: "post1" }]);
    expect(citationRefsOf(otherCard)).toEqual([]);
    expect(citationRefsOf(inline)).toEqual([
      { refKind: "agentChat", refId: "conv1" },
      { refKind: "call", refId: "call1" },
      { refKind: "chatMessage", refId: "msg1" },
      { refKind: "decision", refId: "decision1" },
    ]);
  });

  it("cites a chart's sources", () => {
    const chart = blockOf({
      type: STORY_NODE.chart,
      attrs: {
        blockId: "c1",
        chart: null,
        sources: [messageSource("chat_message", "msg1"), callResource("call1", null)],
      },
    });

    expect(citationRefsOf(chart)).toEqual([
      { refKind: "call", refId: "call1" },
      { refKind: "chatMessage", refId: "msg1" },
    ]);
  });

  it("leaves nested blocks their own citations and keeps id-less children with the parent", () => {
    const list = blockOf(
      bulletList(
        "l1",
        listItem(
          "li1",
          paragraph("p5", text("Nested", provenance(messageSource("chat_message", "msg1")))),
        ),
        listItem(
          "li2",
          paragraph(null, text("Unnamed", provenance(messageSource("chat_message", "msg2")))),
        ),
      ),
    );
    const first = list.child(0);

    expect(citationRefsOf(list)).toEqual([]);
    expect(citationRefsOf(first)).toEqual([]);
    expect(citationRefsOf(first.child(0))).toEqual([{ refKind: "chatMessage", refId: "msg1" }]);
    expect(citationRefsOf(list.child(1))).toEqual([{ refKind: "chatMessage", refId: "msg2" }]);
  });

  it("cites gated content because the core is unprojected", () => {
    const section = blockOf(
      privateSection(
        { blockId: "s1", gate: TEAM },
        paragraph(
          "p2",
          text("Budget", gateMark(TEAM), provenance(messageSource("dm_message", "dm1"))),
        ),
      ),
    );
    const inlineGate = blockOf(
      paragraph(
        "p3",
        text("Public "),
        text("secret", gateMark(TEAM), provenance(messageSource("chat_message", "msg1"))),
      ),
    );

    expect(citationRefsOf(section)).toEqual([]);
    expect(citationRefsOf(section.child(0))).toEqual([{ refKind: "dmMessage", refId: "dm1" }]);
    expect(citationRefsOf(inlineGate)).toEqual([{ refKind: "chatMessage", refId: "msg1" }]);
  });

  it("finds nothing in hidden anchors", () => {
    expect(
      citationRefsOf(
        blockOf(paragraph("p1", text("Visible"), hiddenInline("aaaaaaaaaaaaaaaaaaaaaa"))),
      ),
    ).toEqual([]);
    expect(citationRefsOf(blockOf(SECTION_ANCHOR))).toEqual([]);
  });

  it("dedupes repeated refs and skips malformed sources without dropping their siblings", () => {
    const block = blockOf(
      paragraph(
        "p1",
        text("Ship", provenance(messageSource("chat_message", "msg1"))),
        text(
          " Friday",
          provenance(
            messageSource("chat_message", "msg1"),
            messageSource("chat_message", ""),
            messageSource("bogus", "x1"),
            "not a source",
            messageSource("dm_message", "dm1"),
          ),
        ),
      ),
    );

    expect(citationRefsOf(block)).toEqual([
      { refKind: "chatMessage", refId: "msg1" },
      { refKind: "dmMessage", refId: "dm1" },
    ]);
  });
});
