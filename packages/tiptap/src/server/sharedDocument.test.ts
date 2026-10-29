import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { HashMap, HashSet, Schema } from "effect";
import {
  ExternalReferenceAttrsSchema,
  parseReferenceUrl,
  TiptapDocumentValidationSchema,
} from "#isomorphic/index.ts";
import {
  quotedVideoIds,
  referencedAgentIds,
  referencedCallIds,
  referencedConversationIds,
  referencedDecisionIds,
  referencedMessageIds,
  sanitizeSharedDocument,
  sanitizeSharedPrompt,
  sanitizeViewerDocument,
} from "./sharedDocument.ts";

const HOST_CIRCLE_ID = "circle_host";
const SHARED_POST_ID = "post_shared";
const SHARED_REPLY_ID = "reply_shared";

const SHARED_VIDEO_ID = "file_shared_video";

const scope = {
  teamId: HOST_CIRCLE_ID,
  sharedIds: HashSet.make(SHARED_POST_ID, SHARED_REPLY_ID, SHARED_VIDEO_ID),
  calls: HashMap.empty(),
};

const ANCHOR = { exact: "ship on Friday", prefix: "", suffix: "", start: 0 };

const text = (value: string, marks?: JSONContent["marks"]): JSONContent =>
  marks === undefined ? { type: "text", text: value } : { type: "text", text: value, marks };

const paragraph = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "paragraph",
  content: [...content],
});

const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

interface MentionOptions {
  readonly itemType: string;
  readonly id: string;
  readonly text: string;
  readonly contextLabel?: string;
}

const mention = ({ itemType, id, text: label, contextLabel }: MentionOptions): JSONContent => ({
  type: "mention",
  attrs: { itemType, id, text: label, emoji: null, contextLabel: contextLabel ?? null },
});

const quote = (source: { readonly kind: string; readonly id: string }, excerpt: JSONContent) => ({
  type: "quote",
  attrs: { source, anchor: ANCHOR },
  content: [excerpt],
});

const reintersectReference = (identifier: string, title: string | null): JSONContent => ({
  type: "externalReference",
  attrs: {
    provider: "reintersect",
    identifier,
    url: "https://app.reintersect.com/circles/secret-board/conversation/post_other",
    title,
  },
});

const CALL_ID = "call_board";

const CALL_RECAP_URL = `https://app.reintersect.com/circles/launch/conversation/${SHARED_POST_ID}/call/${CALL_ID}/summary`;

const callReference: JSONContent = {
  type: "externalReference",
  attrs: {
    provider: "reintersect",
    identifier: `call:${CALL_ID}`,
    url: CALL_RECAP_URL,
    title: "Board pricing call",
  },
};

const CALL_SOURCE = {
  kind: "call",
  id: CALL_ID,
  postId: SHARED_POST_ID,
  fromSeq: 3,
  toSeq: 5,
  startMs: 61_000,
  spokenAt: 1_760_000_000_000,
};

const CALL_MESSAGE_SOURCE = {
  kind: "callMessage",
  id: "call_message_1",
  callId: CALL_ID,
  postId: SHARED_POST_ID,
  teamSlug: "launch",
  authorName: "Fabia",
  sentAt: 1_760_000_000_000,
};

const CHAT_CALL_MESSAGE_SOURCE = { ...CALL_MESSAGE_SOURCE, callId: "call_chat" };

const CALL_SUMMARY_SOURCE = {
  kind: "callSummary",
  id: CALL_ID,
  postId: SHARED_POST_ID,
  teamSlug: "launch",
  target: { _tag: "item", topic: 1, item: 2 },
};

const UNSHARED_CALL_QUOTE = {
  type: "blockquote",
  content: [paragraph(text("A quote from a call that is not shared here"))],
};

const YOUTUBE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

const embedAttrs = { ...parseReferenceUrl(YOUTUBE_URL, { appOrigins: [] }), title: "Launch demo" };

const embedBlock = (extra: Record<string, unknown> = {}): JSONContent => ({
  type: "referenceBlock",
  attrs: { ...embedAttrs, ...extra },
});

interface CellOptions {
  readonly type?: "tableCell" | "tableHeader";
  readonly attrs?: Record<string, unknown>;
}

const cell = (content: JSONContent, { type = "tableCell", attrs = {} }: CellOptions = {}) => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, ...attrs },
  content: [content],
});

const table = (...rows: ReadonlyArray<ReadonlyArray<JSONContent>>): JSONContent => ({
  type: "table",
  content: rows.map((cells) => ({ type: "tableRow", content: [...cells] })),
});

const INTEGRATION_BLOCK_ID = "block_deploy_web";

const integrationBlockNode: JSONContent = {
  type: "integrationBlock",
  attrs: {
    blockId: INTEGRATION_BLOCK_ID,
    appId: "app_deploys",
    blockType: "deploy",
    title: "Deploy web",
    summary: "Ships main to production after approval.",
  },
};

const POLL_ID = "poll_launch_day";

const pollNode: JSONContent = {
  type: "poll",
  attrs: {
    id: POLL_ID,
    question: "Which day do we launch?",
    options: [
      { id: "option_thursday", label: "Thursday" },
      { id: "option_friday", label: " Friday " },
      { id: "option_blank", label: " " },
    ],
    allowMultiple: false,
    closesAt: 1_760_000_000_000,
    published: true,
  },
};

const bulletList = (...labels: ReadonlyArray<string>): JSONContent => ({
  type: "bulletList",
  content: labels.map((label) => ({ type: "listItem", content: [paragraph(text(label))] })),
});

describe("sanitizeSharedDocument", () => {
  it("turns mentions into plain labels and hides targets outside the host circle", () => {
    const sanitized = sanitizeSharedDocument(
      scope,
      doc(
        paragraph(
          mention({ itemType: "person", id: "member_fabia", text: "Fabia" }),
          text(" see "),
          mention({
            itemType: "post",
            id: "post_other",
            text: "Acquisition shortlist",
            contextLabel: "Secret board",
          }),
          text(" and "),
          mention({
            itemType: "post",
            id: SHARED_POST_ID,
            text: "Launch plan",
            contextLabel: "Launch partners",
          }),
          text(" in "),
          mention({ itemType: "circle", id: "circle_secret", text: "Secret board" }),
          text(" or "),
          mention({ itemType: "circle", id: HOST_CIRCLE_ID, text: "Launch partners" }),
          text(" via "),
          mention({ itemType: "agentConversation", id: "conv_1", text: "Draft the memo" }),
        ),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(
          text("@Fabia"),
          text(" see "),
          text("a conversation"),
          text(" and "),
          text("Launch plan"),
          text(" in "),
          text("a circle"),
          text(" or "),
          text("Launch partners"),
          text(" via "),
          text("a chat"),
        ),
      ),
    );
  });

  it("turns app mentions into plain @ labels", () => {
    expect(
      sanitizeSharedDocument(
        scope,
        doc(paragraph(mention({ itemType: "app", id: "install_1", text: "Acme Deploys" }))),
      ),
    ).toStrictEqual(doc(paragraph(text("@Acme Deploys"))));
  });

  it("keeps quotes from shared conversations and replaces the others", () => {
    const sanitized = sanitizeSharedDocument(
      scope,
      doc(
        quote(
          { kind: "reply", id: SHARED_REPLY_ID },
          paragraph(text("ship on Friday, "), mention({ itemType: "person", id: "m", text: "Bo" })),
        ),
        quote({ kind: "post", id: "post_other" }, paragraph(text("The acquisition price"))),
        quote({ kind: "video", id: "file_1" }, paragraph(text("Board recording"))),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        { type: "blockquote", content: [paragraph(text("ship on Friday, "), text("@Bo"))] },
        {
          type: "blockquote",
          content: [paragraph(text("A quote from a conversation that is not shared here"))],
        },
        {
          type: "blockquote",
          content: [paragraph(text("A quote from a conversation that is not shared here"))],
        },
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain("acquisition");
    expect(JSON.stringify(sanitized)).not.toContain("Board recording");
  });

  it("reduces Reintersect references to a title or a neutral label and keeps external links", () => {
    const sanitized = sanitizeSharedDocument(
      scope,
      doc(
        paragraph(
          reintersectReference(`post:${SHARED_POST_ID}`, "Launch plan"),
          reintersectReference("post:post_other", "Acquisition shortlist"),
          reintersectReference("decision:dec_1", "Buy Acme"),
        ),
        {
          type: "referenceBlock",
          attrs: {
            provider: "github",
            identifier: "acme/repo#123",
            url: "https://github.com/acme/repo/pull/123",
            title: "Cap the memory window",
          },
        },
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(text("Launch plan"), text("a conversation"), text("a decision")),
        paragraph(
          text("Cap the memory window", [
            { type: "link", attrs: { href: "https://github.com/acme/repo/pull/123" } },
          ]),
        ),
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain("secret-board");
  });

  it("reduces story, person and circle references to their neutral labels", () => {
    const sanitized = sanitizeSharedDocument(
      scope,
      doc(
        paragraph(
          reintersectReference("story:story_1", "Acquisition story"),
          reintersectReference("person:member_1", "Mira Chen"),
          reintersectReference("circle:secret-board", "Secret board"),
        ),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(paragraph(text("a story"), text("a person"), text("a circle"))),
    );
    expect(JSON.stringify(sanitized)).not.toContain("Acquisition");
  });

  it("reads a call that does not cross as a call and hides its quotes, even on a shared conversation", () => {
    const sanitized = sanitizeSharedDocument(
      scope,
      doc(
        paragraph(text("See "), callReference),
        quote(CALL_SOURCE, paragraph(text("We can go to 40 on price"))),
        quote(CALL_MESSAGE_SOURCE, paragraph(text("Floor is 35"))),
        quote(CALL_SUMMARY_SOURCE, paragraph(text("Northwind quoted 18 per seat"))),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(text("See "), text("a call")),
        UNSHARED_CALL_QUOTE,
        UNSHARED_CALL_QUOTE,
        UNSHARED_CALL_QUOTE,
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain(CALL_ID);
    expect(JSON.stringify(sanitized)).not.toContain("Board pricing call");
    expect(JSON.stringify(sanitized)).not.toContain("price");
    expect(JSON.stringify(sanitized)).not.toContain("35");
    expect(JSON.stringify(sanitized)).not.toContain("Northwind");
  });

  it("keeps a table, sanitizes what its cells hold and keeps only the cell layout attributes", () => {
    const sanitized = sanitizeSharedDocument(
      scope,
      doc(
        table(
          [
            cell(paragraph(text("Owner")), {
              type: "tableHeader",
              attrs: { align: "left", internalId: "cell_secret" },
            }),
            cell(paragraph(text("Plan")), { type: "tableHeader", attrs: { colwidth: [160] } }),
          ],
          [
            cell(paragraph(mention({ itemType: "person", id: "member_fabia", text: "Fabia" }))),
            cell(
              paragraph(
                mention({ itemType: "post", id: "post_other", text: "Acquisition shortlist" }),
                text(" first"),
              ),
              { attrs: { colspan: 2 } },
            ),
          ],
        ),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        table(
          [
            cell(paragraph(text("Owner")), { type: "tableHeader", attrs: { align: "left" } }),
            cell(paragraph(text("Plan")), { type: "tableHeader", attrs: { colwidth: [160] } }),
          ],
          [
            cell(paragraph(text("@Fabia"))),
            cell(paragraph(text("a conversation"), text(" first")), { attrs: { colspan: 2 } }),
          ],
        ),
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain("cell_secret");
  });

  it("keeps a live embed as its block with only the reference attributes", () => {
    expect(
      sanitizeSharedDocument(scope, doc(embedBlock({ crawledPageId: "page_secret" }))),
    ).toStrictEqual(doc(embedBlock()));
  });

  it("still reduces a web page block that is not an embed to a link", () => {
    const page = parseReferenceUrl("https://www.example.com/launch-notes", { appOrigins: [] });

    expect(
      sanitizeSharedDocument(scope, doc({ type: "referenceBlock", attrs: page })),
    ).toStrictEqual(
      doc(
        paragraph(
          text("https://www.example.com/launch-notes", [
            { type: "link", attrs: { href: "https://www.example.com/launch-notes" } },
          ]),
        ),
      ),
    );
  });

  it("replaces a poll with its question and options and no poll id", () => {
    const sanitized = sanitizeSharedDocument(scope, doc(paragraph(text("Vote below")), pollNode));

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(text("Vote below")),
        paragraph(text("Which day do we launch?")),
        bulletList("Thursday", "Friday"),
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain(POLL_ID);
    expect(JSON.stringify(sanitized)).not.toContain("option_");
  });

  it("replaces an integration block with its title and summary and no ids", () => {
    const sanitized = sanitizeSharedDocument(
      scope,
      doc(paragraph(text("Ready to ship")), integrationBlockNode),
    );

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(text("Ready to ship")),
        paragraph(text("Deploy web")),
        paragraph(text("Ships main to production after approval.")),
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain(INTEGRATION_BLOCK_ID);
    expect(JSON.stringify(sanitized)).not.toContain("app_deploys");
  });

  it("points an integration block at the target's snapshot of it when one exists", () => {
    const mirrorId = "mirror_peer_copy";
    const sanitized = sanitizeSharedDocument(
      { ...scope, blockMirrors: HashMap.make([INTEGRATION_BLOCK_ID, mirrorId]) },
      doc(integrationBlockNode),
    );

    expect(sanitized).toStrictEqual(
      doc({
        type: "integrationBlock",
        attrs: { ...integrationBlockNode.attrs, blockId: mirrorId },
      }),
    );
    expect(JSON.stringify(sanitized)).not.toContain(INTEGRATION_BLOCK_ID);
  });

  it("drops an integration block whose attributes do not decode", () => {
    expect(
      sanitizeSharedDocument(
        scope,
        doc({ type: "integrationBlock", attrs: { blockId: INTEGRATION_BLOCK_ID } }),
      ),
    ).toStrictEqual(doc());
  });

  it("drops a poll whose attributes do not decode", () => {
    expect(
      sanitizeSharedDocument(scope, doc({ type: "poll", attrs: { id: POLL_ID, question: 7 } })),
    ).toStrictEqual(doc());
  });

  it("drops provenance marks and keeps formatting", () => {
    const sanitized = sanitizeSharedDocument(
      scope,
      doc(
        paragraph(
          text("Ship it", [
            { type: "bold" },
            {
              type: "provenance",
              attrs: { sources: [{ kind: "post", ref: "post_other", quote: "secret" }] },
            },
          ]),
        ),
      ),
    );

    expect(sanitized).toStrictEqual(doc(paragraph(text("Ship it", [{ type: "bold" }]))));
  });
});

const githubReference = (type: "externalReference" | "referenceBlock"): JSONContent => ({
  type,
  attrs: {
    provider: "github",
    identifier: "acme/repo#123",
    url: "https://github.com/acme/repo/pull/123",
    title: "Cap the memory window",
  },
});

const sharedReintersectReference: JSONContent = {
  type: "externalReference",
  attrs: {
    provider: "reintersect",
    identifier: `post:${SHARED_POST_ID}`,
    url: `https://app.reintersect.com/circles/launch/conversation/${SHARED_POST_ID}`,
    title: "Launch plan",
  },
};

const PROVENANCE = {
  type: "provenance",
  attrs: { sources: [{ kind: "post", ref: "post_other", quote: "secret" }] },
};

const viewerUrl = (postId: string) =>
  `https://shared.reintersect.com/connect/conn_1/key_1/c/${postId}`;

const viewerScope = { ...scope, decisions: HashMap.empty(), conversationUrl: viewerUrl };

const MESSAGE_ID = "message_native";
const MESSAGE_URL = `https://app.reintersect.com/circles/launch#chat-${MESSAGE_ID}`;

const messageReference = (type: "externalReference" | "referenceBlock"): JSONContent => ({
  type,
  attrs: {
    provider: "reintersect",
    identifier: `message:${MESSAGE_ID}`,
    url: MESSAGE_URL,
    title: "Source-only cached message prose",
  },
});

describe("native chat reference sanitizers", () => {
  it("collects nested native message references once, independently from conversation and quote IDs", () => {
    const documents = [
      doc(paragraph(messageReference("externalReference")), messageReference("referenceBlock")),
      doc(
        { type: "blockquote", content: [paragraph(messageReference("externalReference"))] },
        paragraph(reintersectReference("post:post_a", "Plan")),
      ),
      doc(quote({ kind: "reply", id: "reply_a" }, paragraph(text("A literal quote")))),
    ];

    expect(referencedMessageIds(documents)).toEqual([MESSAGE_ID]);
    expect(referencedConversationIds(documents)).toEqual(["post_a", "reply_a"]);
  });

  it.each(["externalReference", "referenceBlock"] as const)(
    "uses a neutral message fallback, not cached prose or a conversation label, for delivery %s",
    (type) => {
      const source = messageReference(type);
      const input = type === "externalReference" ? doc(paragraph(source)) : doc(source);

      expect(sanitizeSharedDocument(scope, input)).toStrictEqual(doc(paragraph(text("Message"))));
      expect(
        sanitizeSharedDocument({ ...scope, sharedIds: HashSet.make(MESSAGE_ID) }, input),
      ).toStrictEqual(doc(paragraph(text("Message"))));
    },
  );

  it.each([
    [
      "connect",
      `https://shared.reintersect.com/connect/conn_1/key_1?message=${MESSAGE_ID}#chat-${MESSAGE_ID}`,
    ],
    ["connect relative", `/connect/conn_1/key_1?message=${MESSAGE_ID}#chat-${MESSAGE_ID}`],
    ["public", `#chat-${MESSAGE_ID}`],
  ])(
    "converts accessible %s message chips and blocks to runtime-valid neutral links",
    (_host, url) => {
      const chip = messageReference("externalReference");
      const block = messageReference("referenceBlock");
      const visible = {
        ...viewerScope,
        messages: HashMap.make([MESSAGE_ID, { url }]),
      };
      const sanitized = sanitizeViewerDocument(visible, doc(paragraph(chip), block));
      const linked = text("Message", [{ type: "link", attrs: { href: url } }]);

      expect(Schema.is(ExternalReferenceAttrsSchema)(chip.attrs)).toBe(true);
      expect(Schema.is(ExternalReferenceAttrsSchema)({ ...chip.attrs, url })).toBe(false);
      expect(sanitized).toStrictEqual(doc(paragraph(linked), paragraph(linked)));
      expect(
        Schema.is(TiptapDocumentValidationSchema)({ type: "comments", document: sanitized }),
      ).toBe(true);
      expect(sanitizeViewerDocument(visible, sanitized)).toStrictEqual(sanitized);
      expect(JSON.stringify(sanitized)).not.toContain("Source-only");
      expect(JSON.stringify(sanitized)).not.toContain("app.reintersect.com");
    },
  );

  it("drops missing, removed and out-of-scope sources to unlinked message text even when their IDs appear as shared conversations", () => {
    const input = doc(
      paragraph(messageReference("externalReference")),
      messageReference("referenceBlock"),
    );
    const missing = { ...viewerScope, sharedIds: HashSet.make(MESSAGE_ID) };
    const revoked = { ...missing, messages: HashMap.empty<string, { readonly url: string }>() };
    const fallback = doc(paragraph(text("Message")), paragraph(text("Message")));

    expect(sanitizeViewerDocument(missing, input)).toStrictEqual(fallback);
    expect(sanitizeViewerDocument(revoked, input)).toStrictEqual(fallback);
  });
});

const DECISION_ID = "dec_launch";

const decisionReference = (title: string | null): JSONContent => ({
  type: "referenceBlock",
  attrs: {
    provider: "reintersect",
    identifier: `decision:${DECISION_ID}`,
    url: `https://app.reintersect.com/circles/launch/conversation/${SHARED_POST_ID}#decision-${DECISION_ID}`,
    title,
  },
});

const atViewerUrl = (node: JSONContent): JSONContent => ({
  ...node,
  attrs: { ...node.attrs, url: viewerUrl(SHARED_POST_ID) },
});

describe("sanitizeViewerDocument", () => {
  it("keeps shareable mentions as nodes and relabels the rest exactly like delivery", () => {
    const person = mention({ itemType: "person", id: "member_fabia", text: "Fabia" });
    const sharedPost = mention({ itemType: "post", id: SHARED_POST_ID, text: "Launch plan" });
    const hostCircle = mention({ itemType: "circle", id: HOST_CIRCLE_ID, text: "Launch partners" });

    const sanitized = sanitizeViewerDocument(
      viewerScope,
      doc(
        paragraph(
          person,
          sharedPost,
          hostCircle,
          mention({ itemType: "post", id: "post_other", text: "Acquisition shortlist" }),
          mention({ itemType: "circle", id: "circle_secret", text: "Secret board" }),
          mention({ itemType: "agentConversation", id: "conv_1", text: "Draft the memo" }),
          mention({ itemType: "reintersect", id: "reintersect", text: "Reintersect" }),
          mention({ itemType: "person", id: "member_nameless", text: " " }),
        ),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(
          person,
          sharedPost,
          hostCircle,
          text("a conversation"),
          text("a circle"),
          text("a chat"),
          text("@Reintersect"),
        ),
      ),
    );
  });

  it("keeps visible quotes as quote nodes, including shared video quotes", () => {
    const replyQuote = quote(
      { kind: "reply", id: SHARED_REPLY_ID },
      paragraph(
        text("ship on Friday, "),
        mention({ itemType: "post", id: "post_other", text: "X" }),
      ),
    );
    const videoQuote = {
      type: "quote",
      attrs: {
        source: { kind: "video", id: SHARED_VIDEO_ID, timeMs: 5000, label: "Demo" },
        anchor: ANCHOR,
      },
      content: [paragraph(text("ship on Friday"))],
    };
    const hiddenVideoQuote = {
      type: "quote",
      attrs: {
        source: { kind: "video", id: "file_board", timeMs: 1000, label: "Board" },
        anchor: ANCHOR,
      },
      content: [paragraph(text("Board recording"))],
    };

    const sanitized = sanitizeViewerDocument(
      viewerScope,
      doc(replyQuote, videoQuote, hiddenVideoQuote),
    );

    expect(sanitized).toStrictEqual(
      doc(
        {
          ...replyQuote,
          content: [paragraph(text("ship on Friday, "), text("a conversation"))],
        },
        videoQuote,
        {
          type: "blockquote",
          content: [paragraph(text("A quote from a conversation that is not shared here"))],
        },
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain("Board recording");
  });

  it("keeps external and shared Reintersect references as nodes and relabels hidden ones", () => {
    const sanitized = sanitizeViewerDocument(
      viewerScope,
      doc(
        paragraph(
          githubReference("externalReference"),
          sharedReintersectReference,
          reintersectReference("post:post_other", "Acquisition shortlist"),
          reintersectReference("decision:dec_1", "Buy Acme"),
        ),
        githubReference("referenceBlock"),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(
          githubReference("externalReference"),
          atViewerUrl(sharedReintersectReference),
          text("a conversation"),
          text("a decision"),
        ),
        githubReference("referenceBlock"),
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain("secret-board");
  });

  it("points shared Reintersect references at their viewer page instead of the circle", () => {
    const block = { ...sharedReintersectReference, type: "referenceBlock" };

    const sanitized = sanitizeViewerDocument(
      viewerScope,
      doc(paragraph({ ...sharedReintersectReference, marks: [PROVENANCE] }), block),
    );

    expect(sanitized).toStrictEqual(
      doc(paragraph({ ...atViewerUrl(sharedReintersectReference), marks: [] }), atViewerUrl(block)),
    );
    expect(JSON.stringify(sanitized)).not.toContain("circles/launch");
  });

  it("resolves a decision whose conversation the viewer can see and hides the rest", () => {
    const decisionUrl = `${viewerUrl(SHARED_POST_ID)}#decision`;
    const sanitized = sanitizeViewerDocument(
      {
        ...viewerScope,
        decisions: HashMap.make([DECISION_ID, { title: "Ship Friday", url: decisionUrl }]),
      },
      doc(decisionReference(null), decisionReference("Launch call"), decisionReference(" ")),
    );
    const resolved = (title: string) => ({
      ...decisionReference(title),
      attrs: { ...decisionReference(title).attrs, url: decisionUrl },
    });

    expect(sanitized).toStrictEqual(
      doc(resolved("Ship Friday"), resolved("Launch call"), resolved("Ship Friday")),
    );
    expect(
      sanitizeViewerDocument(viewerScope, doc(decisionReference("Launch call"))),
    ).toStrictEqual(doc(paragraph(text("a decision"))));
    expect(sanitizeSharedDocument(scope, doc(decisionReference("Launch call")))).toStrictEqual(
      doc(paragraph(text("a decision"))),
    );
  });

  it("drops provenance marks from kept nodes and text", () => {
    const emoji = { type: "customEmoji", attrs: { id: "emoji_1", name: "party" } };
    const person = mention({ itemType: "person", id: "member_fabia", text: "Fabia" });

    const sanitized = sanitizeViewerDocument(
      viewerScope,
      doc(
        paragraph(
          text("Ship it", [{ type: "bold" }, PROVENANCE]),
          { ...person, marks: [PROVENANCE] },
          { ...emoji, marks: [{ type: "italic" }, PROVENANCE] },
        ),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(
          text("Ship it", [{ type: "bold" }]),
          { ...person, marks: [] },
          { ...emoji, marks: [{ type: "italic" }] },
        ),
      ),
    );
  });

  it("relabels references to calls the viewer cannot see and hides their quotes", () => {
    const sanitized = sanitizeViewerDocument(
      viewerScope,
      doc(
        paragraph(callReference),
        { ...callReference, type: "referenceBlock" },
        quote(CALL_SOURCE, paragraph(text("We can go to 40 on price"))),
        quote(CALL_MESSAGE_SOURCE, paragraph(text("Floor is 35"))),
        quote(CALL_SUMMARY_SOURCE, paragraph(text("Northwind quoted 18 per seat"))),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(text("a call")),
        paragraph(text("a call")),
        UNSHARED_CALL_QUOTE,
        UNSHARED_CALL_QUOTE,
        UNSHARED_CALL_QUOTE,
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain("/call/");
  });

  it("keeps tables and live embeds as nodes and relabels what the cells hide", () => {
    const sanitized = sanitizeViewerDocument(
      viewerScope,
      doc(
        table(
          [cell(paragraph(text("Owner", [{ type: "bold" }, PROVENANCE])), { type: "tableHeader" })],
          [cell(paragraph(mention({ itemType: "post", id: "post_other", text: "Shortlist" })))],
        ),
        { ...embedBlock({ crawledPageId: "page_secret" }), marks: [PROVENANCE] },
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        table(
          [cell(paragraph(text("Owner", [{ type: "bold" }])), { type: "tableHeader" })],
          [cell(paragraph(text("a conversation")))],
        ),
        { ...embedBlock(), marks: [] },
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain("page_secret");
  });

  it("keeps an integration block as its node", () => {
    expect(sanitizeViewerDocument(viewerScope, doc(integrationBlockNode))).toStrictEqual(
      doc(integrationBlockNode),
    );
  });

  it("keeps a poll as its node", () => {
    expect(sanitizeViewerDocument(viewerScope, doc(pollNode))).toStrictEqual(doc(pollNode));
  });

  it("leaves delivery hiding video quotes even when the video is shared", () => {
    const videoQuote = {
      type: "quote",
      attrs: {
        source: { kind: "video", id: SHARED_VIDEO_ID, timeMs: 5000, label: "Demo" },
        anchor: ANCHOR,
      },
      content: [paragraph(text("Demo moment"))],
    };

    expect(sanitizeSharedDocument(scope, doc(videoQuote))).toStrictEqual(
      doc({
        type: "blockquote",
        content: [paragraph(text("A quote from a conversation that is not shared here"))],
      }),
    );
  });
});

const PEER_CALL = {
  callId: "mirror_partners",
  postId: "post_partners",
  teamSlug: "partners",
  title: "Pricing review",
};

const crossedScope = { ...scope, calls: HashMap.make([CALL_ID, PEER_CALL]) };

const crossedCallQuotes = doc(
  quote(
    CALL_SOURCE,
    paragraph(
      text("We can go to 40", [PROVENANCE]),
      mention({ itemType: "post", id: "post_other", text: "Shortlist" }),
    ),
  ),
  quote(CALL_MESSAGE_SOURCE, paragraph(text("Floor is 35"))),
  quote(CALL_SUMMARY_SOURCE, paragraph(text("Northwind quoted 18 per seat"))),
);

interface CallQuoteNodeOptions {
  readonly source: Record<string, unknown>;
  readonly excerpt: JSONContent;
}

const callQuoteNode = ({ source, excerpt }: CallQuoteNodeOptions): JSONContent => ({
  type: "quote",
  attrs: { source, anchor: ANCHOR },
  content: [excerpt],
});

const VIEWER_RECAP_URL = `https://shared.reintersect.com/connect/conn_1/key_1/c/${SHARED_POST_ID}/call/call_origin`;

describe("calls that cross", () => {
  it("keeps quotes from a crossed call as quotes that point at the target's copy", () => {
    expect(sanitizeSharedDocument(crossedScope, crossedCallQuotes)).toStrictEqual(
      doc(
        callQuoteNode({
          source: { ...CALL_SOURCE, id: PEER_CALL.callId, postId: PEER_CALL.postId },
          excerpt: paragraph(text("We can go to 40", []), text("a conversation")),
        }),
        callQuoteNode({
          source: {
            ...CALL_MESSAGE_SOURCE,
            callId: PEER_CALL.callId,
            postId: PEER_CALL.postId,
            teamSlug: PEER_CALL.teamSlug,
          },
          excerpt: paragraph(text("Floor is 35")),
        }),
        callQuoteNode({
          source: {
            ...CALL_SUMMARY_SOURCE,
            id: PEER_CALL.callId,
            postId: PEER_CALL.postId,
            teamSlug: PEER_CALL.teamSlug,
          },
          excerpt: paragraph(text("Northwind quoted 18 per seat")),
        }),
      ),
    );
  });

  it("leaves a call quote unchanged when the target already uses the written ids", () => {
    const sameIds = {
      ...scope,
      calls: HashMap.make([
        CALL_ID,
        { callId: CALL_ID, postId: SHARED_POST_ID, teamSlug: "launch", title: null },
      ]),
    };
    const summaryQuote = quote(CALL_SUMMARY_SOURCE, paragraph(text("Northwind")));

    expect(sanitizeSharedDocument(sameIds, doc(summaryQuote))).toStrictEqual(doc(summaryQuote));
  });

  it("reads a crossed call reference as its title, then the call title, else a call", () => {
    const untitled = {
      ...callReference,
      attrs: { ...callReference.attrs, title: " " },
    };

    expect(
      sanitizeSharedDocument(
        crossedScope,
        doc(
          paragraph(callReference, text(" "), untitled),
          paragraph(reintersectReference("call:call_private", "Acquisition call")),
        ),
      ),
    ).toStrictEqual(
      doc(
        paragraph(text("Board pricing call"), text(" "), text("Pricing review")),
        paragraph(text("a call")),
      ),
    );
  });

  it("points a visible call's quotes and references at the origin call and its viewer page", () => {
    const visibleScope = {
      ...viewerScope,
      calls: HashMap.make([
        CALL_ID,
        {
          callId: "call_origin",
          postId: SHARED_POST_ID,
          teamSlug: "launch",
          title: "Pricing review",
          url: VIEWER_RECAP_URL,
        },
      ]),
    };
    const visibleReference = (node: JSONContent): JSONContent => ({
      ...node,
      attrs: { ...node.attrs, identifier: "call:call_origin", url: VIEWER_RECAP_URL },
    });

    const sanitized = sanitizeViewerDocument(
      visibleScope,
      doc(
        paragraph(callReference),
        { ...callReference, type: "referenceBlock" },
        quote(CALL_SOURCE, paragraph(text("We can go to 40"))),
        quote(CALL_MESSAGE_SOURCE, paragraph(text("Floor is 35"))),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(visibleReference(callReference)),
        visibleReference({ ...callReference, type: "referenceBlock" }),
        callQuoteNode({
          source: { ...CALL_SOURCE, id: "call_origin" },
          excerpt: paragraph(text("We can go to 40")),
        }),
        callQuoteNode({
          source: { ...CALL_MESSAGE_SOURCE, callId: "call_origin" },
          excerpt: paragraph(text("Floor is 35")),
        }),
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain("app.reintersect.com");
  });
});

describe("quotedVideoIds", () => {
  it("collects the videos a document quotes, once", () => {
    const videoQuote = (id: string) => ({
      type: "quote",
      attrs: { source: { kind: "video", id, timeMs: 0, label: "Demo" }, anchor: ANCHOR },
      content: [paragraph(text("Demo"))],
    });

    expect(
      quotedVideoIds([
        doc(videoQuote("file_1"), quote({ kind: "reply", id: "reply_c" }, paragraph(text("x")))),
        doc(videoQuote("file_1"), videoQuote("file_2")),
      ]),
    ).toEqual(["file_1", "file_2"]);
  });
});

describe("referencedConversationIds", () => {
  it("collects the conversations a document mentions, quotes or references, once", () => {
    const ids = referencedConversationIds([
      doc(
        paragraph(
          mention({ itemType: "post", id: "post_a", text: "Plan" }),
          mention({ itemType: "person", id: "member_fabia", text: "Fabia" }),
          reintersectReference("post:post_b", "Launch"),
          reintersectReference("decision:dec_1", "Buy Acme"),
        ),
        quote({ kind: "reply", id: "reply_c" }, paragraph(text("ship it"))),
        quote({ kind: "video", id: "file_1" }, paragraph(text("Recording"))),
      ),
      doc(paragraph(mention({ itemType: "post", id: "post_a", text: "Plan" }))),
    ]);

    expect(ids).toEqual(["post_a", "post_b", "reply_c"]);
  });

  it("never collects call ids from call references or call quotes", () => {
    const ids = referencedConversationIds([
      doc(
        paragraph(callReference),
        quote(CALL_SOURCE, paragraph(text("price"))),
        quote(CALL_MESSAGE_SOURCE, paragraph(text("floor"))),
      ),
    ]);

    expect(ids).toEqual([]);
  });
});

describe("referencedCallIds", () => {
  it("collects the calls a document quotes or references, once", () => {
    expect(
      referencedCallIds([
        doc(
          paragraph(callReference, reintersectReference("post:post_a", "Plan")),
          quote(CALL_SOURCE, paragraph(text("price"))),
          quote(CHAT_CALL_MESSAGE_SOURCE, paragraph(text("floor"))),
        ),
        doc(
          quote({ ...CALL_SUMMARY_SOURCE, id: "call_summary" }, paragraph(text("seats"))),
          quote({ kind: "reply", id: "reply_c" }, paragraph(text("ship it"))),
        ),
      ]),
    ).toEqual([CALL_ID, "call_chat", "call_summary"]);
  });
});

describe("referencedDecisionIds", () => {
  it("collects the decisions a document references, once", () => {
    expect(
      referencedDecisionIds([
        doc(decisionReference("Ship"), paragraph(reintersectReference("post:post_a", "Plan"))),
        doc(decisionReference(null), paragraph(callReference)),
      ]),
    ).toEqual([DECISION_ID]);
  });
});

describe("sanitizeSharedPrompt", () => {
  it("keeps external chips as nodes and relabels everything else like delivery", () => {
    const sanitized = sanitizeSharedPrompt(
      scope,
      doc(
        paragraph(
          mention({ itemType: "person", id: "member_fabia", text: "Fabia" }),
          text(" review "),
          { ...githubReference("externalReference"), marks: [PROVENANCE] },
          text(" for "),
          reintersectReference("decision:dec_1", "Buy Acme"),
        ),
        githubReference("referenceBlock"),
      ),
    );

    expect(sanitized).toStrictEqual(
      doc(
        paragraph(
          text("@Fabia"),
          text(" review "),
          { ...githubReference("externalReference"), marks: [] },
          text(" for "),
          text("a decision"),
        ),
        paragraph(
          text("Cap the memory window", [
            { type: "link", attrs: { href: "https://github.com/acme/repo/pull/123" } },
          ]),
        ),
      ),
    );
    expect(JSON.stringify(sanitized)).not.toContain("secret-board");
  });
});

describe("references to things with their own public link", () => {
  const DECISION_LINK = "https://shared.reintersect.com/decision/token_decision";
  const AGENT_LINK = "https://shared.reintersect.com/chat/token_agent";
  const POST_LINK = "https://shared.reintersect.com/post/token_post";

  const publicLinks = HashMap.make(
    ["decision:dec_1", { url: DECISION_LINK, title: "Buy Acme" }],
    ["agent:agent_1", { url: AGENT_LINK, title: "Pricing research" }],
    ["post:post_other", { url: POST_LINK, title: "Acquisition shortlist" }],
  );

  const agentReference = (type: "externalReference" | "referenceBlock"): JSONContent => ({
    type,
    attrs: {
      provider: "reintersect",
      identifier: "agent:agent_1",
      url: "https://app.reintersect.com/agents/agent_1",
      title: null,
    },
  });

  const linked = (label: string, href: string) => text(label, [{ type: "link", attrs: { href } }]);

  const document = doc(
    paragraph(
      reintersectReference("decision:dec_1", "Buy Acme for parts"),
      text(" "),
      agentReference("externalReference"),
      text(" "),
      mention({ itemType: "agentConversation", id: "agent_1", text: "" }),
      text(" "),
      mention({ itemType: "post", id: "post_other", text: "Shortlist" }),
      text(" "),
      reintersectReference("decision:dec_private", "Fire the vendor"),
    ),
    agentReference("referenceBlock"),
  );

  const expected = doc(
    paragraph(
      linked("Buy Acme for parts", DECISION_LINK),
      text(" "),
      linked("Pricing research", AGENT_LINK),
      text(" "),
      linked("Pricing research", AGENT_LINK),
      text(" "),
      linked("Shortlist", POST_LINK),
      text(" "),
      text("a decision"),
    ),
    paragraph(linked("Pricing research", AGENT_LINK)),
  );

  it("links them to their public page in delivery and keeps the rest neutral", () => {
    expect(sanitizeSharedDocument({ ...scope, publicLinks }, document)).toStrictEqual(expected);
  });

  it("links them to their public page on a viewer page that cannot show them", () => {
    expect(sanitizeViewerDocument({ ...viewerScope, publicLinks }, document)).toStrictEqual(
      expected,
    );
  });

  it("replaces the link a reference sat inside rather than stacking a second one", () => {
    const inLink = {
      ...reintersectReference("decision:dec_1", "Buy Acme"),
      marks: [{ type: "link", attrs: { href: "https://example.com" } }, { type: "bold" }],
    };

    expect(sanitizeSharedDocument({ ...scope, publicLinks }, doc(paragraph(inLink)))).toStrictEqual(
      doc(
        paragraph(
          text("Buy Acme", [{ type: "bold" }, { type: "link", attrs: { href: DECISION_LINK } }]),
        ),
      ),
    );
  });

  it("collects the agent chats a document mentions or references, once", () => {
    expect(referencedAgentIds([document])).toEqual(["agent_1"]);
  });
});
