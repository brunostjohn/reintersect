import type { ActorKind } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type { CircleAgentReplySource, CircleAgentThreadRoot } from "#circleAgent/types";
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
import {
  addsReintersectMention,
  circleAgentEditTrigger,
  circleAgentTrigger,
} from "#circleAgent/trigger";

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

interface EditedReplyOptions {
  readonly content: JSONContent;
  readonly threadRoot?: Option.Option<CircleAgentThreadRoot>;
  readonly sharedAcrossConnection?: boolean;
}

const editedReply = ({
  content,
  threadRoot = Option.none(),
  sharedAcrossConnection = false,
}: EditedReplyOptions) =>
  ({
    kind: "reply",
    id: REPLY_ID,
    authorKind: "member",
    content,
    threadRoot,
    inlineReplyAuthorKind: Option.none(),
    sharedAcrossConnection,
  }) satisfies CircleAgentReplySource;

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
        inlineReplyAuthorKind: Option.none(),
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
        inlineReplyAuthorKind: Option.none(),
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
        inlineReplyAuthorKind: Option.none(),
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
        inlineReplyAuthorKind: Option.none(),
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
        inlineReplyAuthorKind: Option.none(),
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
        inlineReplyAuthorKind: Option.none(),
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
        inlineReplyAuthorKind: Option.none(),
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
        inlineReplyAuthorKind: Option.none(),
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
        inlineReplyAuthorKind: Option.none(),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.none());
  });

  it("answers an inline reply to its own message without a mention", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: plain,
        threadRoot: Option.none(),
        inlineReplyAuthorKind: Option.some("agent"),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.some({ mode: "explicit", repliesToId: REPLY_ID }));
  });

  it("answers an inline reply to its own message explicitly inside a thread", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: plain,
        threadRoot: root("member", plain),
        inlineReplyAuthorKind: Option.some("agent"),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.some({ mode: "explicit", repliesToId: ROOT_ID }));
  });

  it("answers once for an inline reply to it that also mentions it", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: mention,
        threadRoot: Option.none(),
        inlineReplyAuthorKind: Option.some("agent"),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.some({ mode: "explicit", repliesToId: REPLY_ID }));
  });

  it("ignores an inline reply to a person or an app", () => {
    expect(
      [
        circleAgentTrigger({
          kind: "reply",
          id: REPLY_ID,
          authorKind: "member",
          content: plain,
          threadRoot: Option.none(),
          inlineReplyAuthorKind: Option.some("member"),
          sharedAcrossConnection: false,
        }),
        circleAgentTrigger({
          kind: "reply",
          id: REPLY_ID,
          authorKind: "member",
          content: plain,
          threadRoot: Option.none(),
          inlineReplyAuthorKind: Option.some("app"),
          sharedAcrossConnection: false,
        }),
      ].every(Option.isNone),
    ).toBe(true);
  });

  it("never answers its own inline reply to itself", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "agent",
        content: plain,
        threadRoot: Option.none(),
        inlineReplyAuthorKind: Option.some("agent"),
        sharedAcrossConnection: false,
      }),
    ).toEqual(Option.none());
  });

  it("never answers an inline reply to it shared with a connected circle", () => {
    expect(
      circleAgentTrigger({
        kind: "reply",
        id: REPLY_ID,
        authorKind: "member",
        content: plain,
        threadRoot: Option.none(),
        inlineReplyAuthorKind: Option.some("agent"),
        sharedAcrossConnection: true,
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
          inlineReplyAuthorKind: Option.none(),
          sharedAcrossConnection: false,
        }),
        circleAgentTrigger({
          kind: "reply",
          id: REPLY_ID,
          authorKind: "app",
          content: plain,
          threadRoot: root("agent", plain),
          inlineReplyAuthorKind: Option.none(),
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
          inlineReplyAuthorKind: Option.none(),
          sharedAcrossConnection: true,
        }),
        circleAgentTrigger({
          kind: "reply",
          id: REPLY_ID,
          authorKind: "member",
          content: mention,
          threadRoot: root("member", plain),
          inlineReplyAuthorKind: Option.none(),
          sharedAcrossConnection: true,
        }),
        circleAgentTrigger({
          kind: "reply",
          id: REPLY_ID,
          authorKind: "member",
          content: plain,
          threadRoot: root("member", mention),
          inlineReplyAuthorKind: Option.none(),
          sharedAcrossConnection: true,
        }),
      ].every(Option.isNone),
    ).toBe(true);
  });
});

describe("addsReintersectMention", () => {
  it("is true only when the new content mentions it and the old content did not", () => {
    expect(addsReintersectMention(plain, mention)).toBe(true);
    expect(addsReintersectMention(mention, mention)).toBe(false);
    expect(addsReintersectMention(mention, plain)).toBe(false);
    expect(addsReintersectMention(plain, plain)).toBe(false);
    expect(addsReintersectMention(plain, quotedMention)).toBe(false);
    expect(addsReintersectMention(quotedMention, mention)).toBe(true);
  });
});

describe("circleAgentEditTrigger", () => {
  it("answers an edit that adds a mention to a top-level reply under that reply", () => {
    expect(
      circleAgentEditTrigger({
        source: editedReply({ content: mention }),
        previousContent: plain,
      }),
    ).toEqual(Option.some({ mode: "explicit", repliesToId: REPLY_ID }));
  });

  it("answers an edit that adds a mention to a nested reply under its thread root", () => {
    expect(
      circleAgentEditTrigger({
        source: editedReply({ content: mention, threadRoot: root("member", plain) }),
        previousContent: plain,
      }),
    ).toEqual(Option.some({ mode: "explicit", repliesToId: ROOT_ID }));
  });

  it("answers an edit that adds a mention to an opening post at the top level", () => {
    expect(
      circleAgentEditTrigger({
        source: {
          kind: "post",
          authorKind: "member",
          content: mention,
          sharedAcrossConnection: false,
        },
        previousContent: plain,
      }),
    ).toEqual(Option.some({ mode: "explicit", repliesToId: null }));
  });

  it("ignores an edit that keeps, removes or only quotes a mention", () => {
    expect(
      [
        circleAgentEditTrigger({
          source: editedReply({ content: mention }),
          previousContent: mention,
        }),
        circleAgentEditTrigger({
          source: editedReply({ content: plain }),
          previousContent: mention,
        }),
        circleAgentEditTrigger({
          source: editedReply({ content: quotedMention }),
          previousContent: plain,
        }),
      ].every(Option.isNone),
    ).toBe(true);
  });

  it("never turns an edited follow-up in its own thread into a turn without a new mention", () => {
    expect(
      circleAgentEditTrigger({
        source: editedReply({
          content: documentNode([textParagraphNode("Thanks, that helps")]),
          threadRoot: root("agent", plain),
        }),
        previousContent: plain,
      }),
    ).toEqual(Option.none());
  });

  it("never answers an edit that adds a mention to a reply shared with a connected circle", () => {
    expect(
      circleAgentEditTrigger({
        source: editedReply({ content: mention, sharedAcrossConnection: true }),
        previousContent: plain,
      }),
    ).toEqual(Option.none());
  });
});
