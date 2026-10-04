import type { ActorKind } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import {
  documentNode,
  paragraphNode,
  quoteNode,
  reintersectMentionNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { circleAgentTrigger } from "#circleAgent/trigger";

const REPLY_ID = "reply-1";
const ROOT_ID = "root-1";

const mention = documentNode([paragraphNode([reintersectMentionNode(), textNode(" summarise")])]);
const plain = documentNode([textParagraphNode("Sounds good to me")]);
const quotedMention = documentNode([
  quoteNode({
    source: { kind: "post", id: "post-1" },
    anchor: { exact: "summarise", prefix: "", suffix: "", start: 0 },
    content: [paragraphNode([reintersectMentionNode(), textNode(" summarise")])],
  }),
  textParagraphNode("Agreed"),
]);

const root = (authorKind: ActorKind, content: JSONContent) =>
  Option.some({ id: ROOT_ID, authorKind, content });

describe("circleAgentTrigger", () => {
  it("answers an opening post that mentions it at the top level", () => {
    expect(
      circleAgentTrigger({
        kind: "post",
        authorKind: "member",
        content: mention,
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.some({ mode: "explicit", repliesToId: null }));
  });

  it("ignores an opening post without a mention", () => {
    expect(
      circleAgentTrigger({
        kind: "post",
        authorKind: "member",
        content: plain,
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.none());
  });

  it("ignores an opening post that only quotes a mention", () => {
    expect(
      circleAgentTrigger({
        kind: "post",
        authorKind: "member",
        content: quotedMention,
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.none());
  });

  it("answers a top-level reply that mentions it under that reply", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: mention,
        threadRoot: Option.none(),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.some({ mode: "explicit", repliesToId: REPLY_ID }));
  });

  it("ignores a top-level reply without a mention", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: plain,
        threadRoot: Option.none(),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.none());
  });

  it("ignores a top-level reply that only quotes a mention", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: quotedMention,
        threadRoot: Option.none(),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.none());
  });

  it("answers a mention under any thread root in that thread", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: mention,
        threadRoot: root("member", plain),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.some({ mode: "explicit", repliesToId: ROOT_ID }));
  });

  it("follows up without a mention in a thread whose root it wrote", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: plain,
        threadRoot: root("agent", plain),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.some({ mode: "implicit", repliesToId: ROOT_ID }));
  });

  it("follows up without a mention in a thread whose root mentions it", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: plain,
        threadRoot: root("member", mention),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.some({ mode: "implicit", repliesToId: ROOT_ID }));
  });

  it("ignores a reply without a mention in a thread it does not own", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: plain,
        threadRoot: root("member", plain),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.none());
  });

  it("does not own a thread whose root only quotes a mention", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: plain,
        threadRoot: root("member", quotedMention),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.none());
  });

  it("ignores a nested reply that only quotes a mention in a thread it does not own", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: quotedMention,
        threadRoot: root("app", plain),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.none());
  });

  it("never answers content written by itself or by an app", () => {
    expect(
      [
        circleAgentTrigger({
          kind: "post",
          authorKind: "app",
          content: mention,
          sharedAcrossConnection: false,
        }),
        circleAgentTrigger({
          kind: "reply",
          id: REPLY_ID,
          authorKind: "agent",
          content: mention,
          threadRoot: root("agent", plain),
          sharedAcrossConnection: false,
        }),
        circleAgentTrigger({
          kind: "reply",
          id: REPLY_ID,
          authorKind: "app",
          content: plain,
          threadRoot: root("agent", plain),
          sharedAcrossConnection: false,
        }),
      ].every(Option.isNone),
    ).toBe(true);
  });

  it("never answers a post or reply shared with a connected circle", () => {
    expect(
      [
        circleAgentTrigger({
          kind: "post",
          authorKind: "member",
          content: mention,
          sharedAcrossConnection: true,
        }),
        circleAgentTrigger({
          kind: "reply",
          id: REPLY_ID,
          authorKind: "member",
          content: mention,
          threadRoot: Option.none(),
          sharedAcrossConnection: true,
        }),
        circleAgentTrigger({
          kind: "reply",
          id: REPLY_ID,
          authorKind: "member",
          content: mention,
          threadRoot: root("member", plain),
          sharedAcrossConnection: true,
        }),
        circleAgentTrigger({
          kind: "reply",
          id: REPLY_ID,
          authorKind: "member",
          content: plain,
          threadRoot: root("member", mention),
          sharedAcrossConnection: true,
        }),
      ].every(Option.isNone),
    ).toBe(true);
  });
});
