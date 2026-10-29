import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { makeExternalReferenceNode } from "#isomorphic/externalReference/attrs.ts";
import { makeReferenceBlockNode } from "#isomorphic/externalReference/referenceBlock.ts";
import { documentNode, paragraphNode, textNode, textParagraphNode } from "./contentBuilders";
import {
  buildDocFromText,
  getContentStatus,
  getCustomEmojiAttrs,
  getExternalReferenceAttrs,
  getLinkHrefs,
  getMatchingNodes,
  getMentionedAgentConversations,
  getMentionedPersonIds,
  getMentionedPostIds,
  getReferenceNodes,
  getUploadAssetIds,
  getVoiceMemoNodes,
  hasInteractiveNode,
  hasPlaceholderNode,
  proseText,
  trimJsonContent,
} from "./contentHelpers";
import { makeCustomEmojiNode } from "./customEmoji/attrs";
import { makeCallQuoteNode, quoteNode } from "./quote";

describe("contentHelpers", () => {
  describe("authored content", () => {
    const personMention = (id: string) => ({
      type: "mention",
      attrs: { itemType: "person", id, text: "Ada", emoji: null, contextLabel: null },
    });
    const quotedParagraph = paragraphNode([
      personMention("member-quoted"),
      textNode("read this", [{ type: "link", attrs: { href: "https://quoted.test" } }]),
      makeExternalReferenceNode({
        provider: "linear",
        identifier: "REI-9",
        url: "https://linear.app/acme/issue/REI-9",
        title: null,
      }),
      makeCustomEmojiNode({ id: "emoji-quoted", name: "partyparrot" }),
    ]);
    const content = documentNode([
      quoteNode({
        source: { kind: "post", id: "post-1" },
        anchor: { exact: "read this", prefix: "", suffix: "", start: 0 },
        content: [quotedParagraph],
      }),
      paragraphNode([
        personMention("member-1"),
        textNode("mine", [{ type: "link", attrs: { href: "https://mine.test" } }]),
      ]),
    ]);

    it("ignores mentions, links, references and emoji inside quotes", () => {
      expect(getMentionedPersonIds(content)).toEqual(["member-1"]);
      expect(getLinkHrefs(content)).toEqual(["https://mine.test"]);
      expect(getExternalReferenceAttrs(content)).toStrictEqual([]);
      expect(getCustomEmojiAttrs(content)).toStrictEqual([]);
    });

    it("still finds every node, quoted or not, through getMatchingNodes", () => {
      expect(getMatchingNodes(content, "mention")).toHaveLength(2);
    });
  });

  it("collects agent conversation mentions with their titles, once each", () => {
    const mention = (id: string, text: string) => ({
      type: "mention",
      attrs: { itemType: "agentConversation", id, text, emoji: null, contextLabel: null },
    });
    const content: JSONContent = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            mention("conversation-1", "Pricing rethink"),
            mention("conversation-1", "Pricing rethink"),
            mention("conversation-2", "Churn review"),
            { type: "mention", attrs: { itemType: "person", id: "member-1", text: "Fabia" } },
          ],
        },
      ],
    };

    expect(getMentionedAgentConversations(content)).toStrictEqual([
      { id: "conversation-1", title: "Pricing rethink" },
      { id: "conversation-2", title: "Churn review" },
    ]);
  });

  it("extracts unique person mentions across nested content documents", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { id: "member-1", itemType: "person" } },
            { type: "mention", attrs: { id: "circle-1", itemType: "circle" } },
            { type: "mention", attrs: { id: "member-1", itemType: "person" } },
          ],
        },
      ],
    };
    const title = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "mention", attrs: { id: "member-2", itemType: "person" } }],
        },
      ],
    };

    expect(getMentionedPersonIds(title, content)).toEqual(["member-2", "member-1"]);
  });

  it("extracts unique post mentions recursively and ignores other mention kinds", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { id: "post-1", itemType: "post" } },
            { type: "mention", attrs: { id: "member-1", itemType: "person" } },
            { type: "mention", attrs: { id: "circle-1", itemType: "circle" } },
            { type: "mention", attrs: { id: "post-1", itemType: "post" } },
          ],
        },
        {
          type: "blockquote",
          content: [
            {
              type: "paragraph",
              content: [{ type: "mention", attrs: { id: "post-2", itemType: "post" } }],
            },
          ],
        },
      ],
    };

    expect(getMentionedPostIds(content)).toEqual(["post-1", "post-2"]);
  });

  it("ignores malformed mention attrs when extracting post mentions", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { itemType: "post" } },
            { type: "mention", attrs: { id: "", itemType: "post" } },
            { type: "mention" },
            { type: "mention", attrs: { id: "post-3", itemType: "post" } },
          ],
        },
      ],
    };

    expect(getMentionedPostIds(undefined, null, content)).toEqual(["post-3"]);
  });

  it("collects custom emoji attrs once per id and skips malformed nodes", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } },
            { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } },
            { type: "customEmoji", attrs: { id: "", name: "broken" } },
            { type: "customEmoji", attrs: { id: "emoji-3", name: "No Spaces" } },
            { type: "customEmoji" },
          ],
        },
        {
          type: "blockquote",
          content: [
            {
              type: "paragraph",
              content: [{ type: "customEmoji", attrs: { id: "emoji-2", name: "ship-it" } }],
            },
          ],
        },
      ],
    };
    const title = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "customEmoji", attrs: { id: "emoji-2", name: "ship-it" } }],
        },
      ],
    };

    expect(getCustomEmojiAttrs(null, content, title)).toEqual([
      { id: "emoji-1", name: "party" },
      { id: "emoji-2", name: "ship-it" },
    ]);
  });

  describe("getLinkHrefs", () => {
    it("collects unique link hrefs across documents in first-seen order", () => {
      const title = documentNode([
        paragraphNode([textNode("docs", [{ type: "link", attrs: { href: "https://one.test" } }])]),
      ]);
      const content = documentNode([
        paragraphNode([
          textNode("again", [{ type: "link", attrs: { href: "https://one.test" } }]),
          textNode("other", [{ type: "link", attrs: { href: "https://two.test" } }]),
        ]),
        {
          type: "blockquote",
          content: [
            paragraphNode([
              textNode("nested", [{ type: "link", attrs: { href: "https://three.test" } }]),
            ]),
          ],
        },
      ]);

      expect(getLinkHrefs(title, content)).toEqual([
        "https://one.test",
        "https://two.test",
        "https://three.test",
      ]);
    });

    it("ignores text without link marks and links without a string href", () => {
      const content = documentNode([
        textParagraphNode("plain"),
        paragraphNode([
          textNode("bold", [{ type: "bold" }]),
          textNode("numeric", [{ type: "link", attrs: { href: 42 } }]),
          textNode("missing", [{ type: "link" }]),
          textNode("kept", [{ type: "link", attrs: { href: "https://kept.test" } }]),
        ]),
      ]);

      expect(getLinkHrefs(content)).toEqual(["https://kept.test"]);
    });

    it("tolerates null and undefined documents", () => {
      const content = documentNode([
        paragraphNode([textNode("docs", [{ type: "link", attrs: { href: "https://kept.test" } }])]),
      ]);

      expect(getLinkHrefs(null, undefined)).toEqual([]);
      expect(getLinkHrefs(undefined, content, null)).toEqual(["https://kept.test"]);
    });
  });

  describe("getExternalReferenceAttrs", () => {
    const pullRequest = {
      provider: "github" as const,
      identifier: "acme/repo#123",
      url: "https://github.com/acme/repo/pull/123",
      title: "Cap the memory window",
    };
    const issue = {
      provider: "linear" as const,
      identifier: "REI-123",
      url: "https://linear.app/acme/issue/REI-123/fix",
      title: null,
    };

    it("collects reference nodes across documents, once per url, in first-seen order", () => {
      const title = documentNode([paragraphNode([makeExternalReferenceNode(issue)])]);
      const content = documentNode([
        paragraphNode([makeExternalReferenceNode(pullRequest), makeExternalReferenceNode(issue)]),
        {
          type: "blockquote",
          content: [
            paragraphNode([makeExternalReferenceNode({ ...pullRequest, title: "Renamed later" })]),
          ],
        },
      ]);

      expect(getExternalReferenceAttrs(title, null, content, undefined)).toStrictEqual([
        issue,
        pullRequest,
      ]);
    });

    it("drops nodes whose attrs do not decode and leaves other node types alone", () => {
      const content = documentNode([
        paragraphNode([
          { type: "externalReference", attrs: { provider: "github", identifier: "acme/repo#123" } },
          {
            type: "externalReference",
            attrs: { ...pullRequest, url: "https://github.com/acme/repo/pull/999" },
          },
          { type: "externalReference" },
          { type: "mention", attrs: { id: "post-1", itemType: "post" } },
          makeExternalReferenceNode(pullRequest),
        ]),
      ]);

      expect(getExternalReferenceAttrs(content)).toStrictEqual([pullRequest]);
      expect(getExternalReferenceAttrs()).toStrictEqual([]);
    });

    it("matches blocks as well as chips and still collects each url once", () => {
      const content = documentNode([
        makeReferenceBlockNode(issue),
        paragraphNode([makeExternalReferenceNode(issue), makeExternalReferenceNode(pullRequest)]),
      ]);

      expect(getExternalReferenceAttrs(content)).toStrictEqual([issue, pullRequest]);
      expect(hasInteractiveNode(documentNode([makeReferenceBlockNode(pullRequest)]))).toBe(true);
    });
  });

  describe("getReferenceNodes", () => {
    const pullRequest = {
      provider: "github" as const,
      identifier: "acme/repo#123",
      url: "https://github.com/acme/repo/pull/123",
      title: "Cap the memory window",
    };
    const issue = {
      provider: "linear" as const,
      identifier: "REI-123",
      url: "https://linear.app/acme/issue/REI-123/fix",
      title: null,
    };

    const deployment = {
      provider: "integration" as const,
      identifier: "app_deploys:deployment:dpl_1",
      url: "https://deploys.example.com/acme/dpl_1",
      title: "Deploy dpl_1",
    };

    it("lists every chip and block in document order without deduping", () => {
      const first = documentNode([
        paragraphNode([textNode("See "), makeExternalReferenceNode(pullRequest)]),
        makeReferenceBlockNode(issue),
      ]);
      const second = documentNode([
        makeReferenceBlockNode(pullRequest),
        { type: "referenceBlock", attrs: { provider: "github" } },
      ]);

      expect(getReferenceNodes(first, null, second)).toStrictEqual([
        { ...pullRequest, form: "chip" },
        { ...issue, form: "block" },
        { ...pullRequest, form: "block" },
      ]);
    });

    it("carries the app identity of an integration chip", () => {
      const content = documentNode([paragraphNode([makeExternalReferenceNode(deployment)])]);

      expect(getReferenceNodes(content)).toStrictEqual([{ ...deployment, form: "chip" }]);
    });
  });

  describe("proseText", () => {
    it("keeps what the author wrote and drops references, mentions, media and bare links", () => {
      const url = "https://example.com/a";
      const content = documentNode([
        paragraphNode([
          textNode("Read "),
          makeExternalReferenceNode({
            provider: "linear",
            identifier: "REI-123",
            url: "https://linear.app/acme/issue/REI-123/fix",
            title: null,
          }),
          textNode(" with "),
          { type: "mention", attrs: { id: "member-1", itemType: "person", text: "Ada" } },
          textNode(" "),
          { type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] },
          textNode(" and "),
          { type: "text", text: "this page", marks: [{ type: "link", attrs: { href: url } }] },
        ]),
        { type: "image", attrs: { id: "image-1" } },
        makeReferenceBlockNode({
          provider: "github",
          identifier: "acme/repo#123",
          url: "https://github.com/acme/repo/pull/123",
          title: "Cap the memory window",
        }),
        textParagraphNode("Second line"),
      ]);

      expect(proseText(content, null)).toBe("Read  with   and this page\nSecond line");
    });
  });

  describe("hasInteractiveNode", () => {
    it("returns false for missing or empty content", () => {
      expect(hasInteractiveNode(undefined)).toBe(false);
      expect(hasInteractiveNode(null)).toBe(false);
      expect(hasInteractiveNode(documentNode())).toBe(false);
    });

    it("finds interactive nodes nested inside content", () => {
      expect(
        hasInteractiveNode(documentNode([{ content: [{ type: "image" }], type: "paragraph" }])),
      ).toBe(true);
      expect(
        hasInteractiveNode(
          documentNode([{ content: [{ type: "codeBlock" }], type: "blockquote" }]),
        ),
      ).toBe(true);
      expect(
        hasInteractiveNode(documentNode([{ content: [{ type: "file" }], type: "paragraph" }])),
      ).toBe(true);
      expect(
        hasInteractiveNode(
          documentNode([
            {
              content: [{ attrs: { id: "emoji-1", name: "party" }, type: "customEmoji" }],
              type: "paragraph",
            },
          ]),
        ),
      ).toBe(true);
    });

    it("treats videos and video moments as interactive", () => {
      expect(hasInteractiveNode(documentNode([{ type: "video" }]))).toBe(true);
      expect(
        hasInteractiveNode(
          documentNode([{ content: [{ type: "videoMoment" }], type: "paragraph" }]),
        ),
      ).toBe(true);
    });

    it("treats a story chart as interactive so first paint draws it", () => {
      expect(
        hasInteractiveNode(
          documentNode([{ attrs: { chart: null, sources: [] }, type: "storyChart" }]),
        ),
      ).toBe(true);
    });

    it("does not treat placeholders as interactive nodes", () => {
      expect(
        hasInteractiveNode(
          documentNode([
            { type: "imagePlaceholder" },
            { type: "filePlaceholder" },
            { type: "videoPlaceholder" },
          ]),
        ),
      ).toBe(false);
    });
  });

  describe("getUploadAssetIds", () => {
    it("collects the id of every file, image and video, nested or not", () => {
      const content = documentNode([
        { attrs: { id: "file-1" }, type: "file" },
        { content: [{ attrs: { id: "image-1" }, type: "image" }], type: "blockquote" },
        { attrs: { id: "video-1" }, type: "video" },
        { attrs: { id: "placeholder-1" }, type: "videoPlaceholder" },
        { attrs: { id: "upload-1", timeMs: 0, label: "" }, type: "videoMoment" },
        { attrs: { id: null }, type: "image" },
      ]);

      expect(getUploadAssetIds(content)).toEqual(["file-1", "image-1", "video-1"]);
      expect(getUploadAssetIds(undefined)).toEqual([]);
    });

    it("treats a voice memo as an upload", () => {
      const content = documentNode([
        { attrs: { id: "file-1" }, type: "file" },
        { attrs: { id: "memo-1" }, type: "voiceMemo" },
      ]);

      expect(getUploadAssetIds(content)).toEqual(["file-1", "memo-1"]);
    });
  });

  describe("getVoiceMemoNodes", () => {
    const memo = (id: string) => ({
      id,
      durationMs: 4000,
      peaks: [0.5],
      mimeType: "audio/webm",
      size: 1000,
    });

    it("decodes every memo across documents in order and skips invalid ones", () => {
      const first = documentNode([
        { attrs: memo("memo-1"), type: "voiceMemo" },
        { attrs: { ...memo("memo-bad"), mimeType: "image/png" }, type: "voiceMemo" },
        { content: [{ attrs: memo("memo-2"), type: "voiceMemo" }], type: "blockquote" },
      ]);
      const second = documentNode([{ attrs: memo("memo-3"), type: "voiceMemo" }]);

      expect(getVoiceMemoNodes(first, null, second)).toEqual([
        memo("memo-1"),
        memo("memo-2"),
        memo("memo-3"),
      ]);
      expect(getVoiceMemoNodes(undefined)).toEqual([]);
    });
  });

  describe("hasPlaceholderNode", () => {
    it("finds placeholders nested inside content", () => {
      expect(
        hasPlaceholderNode(
          documentNode([{ content: [{ type: "imagePlaceholder" }], type: "paragraph" }]),
        ),
      ).toBe(true);
      expect(
        hasPlaceholderNode(
          documentNode([{ content: [{ type: "filePlaceholder" }], type: "paragraph" }]),
        ),
      ).toBe(true);
      expect(hasPlaceholderNode(documentNode([{ type: "videoPlaceholder" }]))).toBe(true);
    });
  });

  describe("getContentStatus", () => {
    it("marks empty content as not ready", () => {
      expect(getContentStatus(documentNode())).toStrictEqual({
        hasInteractive: false,
        hasPlaceholder: false,
        isEmpty: true,
        ready: false,
      });
    });

    it("marks placeholder content as not ready", () => {
      expect(getContentStatus(documentNode([{ type: "imagePlaceholder" }]))).toStrictEqual({
        hasInteractive: false,
        hasPlaceholder: true,
        isEmpty: false,
        ready: false,
      });
    });

    it("counts a call quote as content, because the words are the poster's receipt", () => {
      const callQuote = makeCallQuoteNode({
        source: {
          kind: "call",
          id: "call-1",
          postId: "post-1",
          fromSeq: 4,
          toSeq: 5,
          startMs: 12_000,
          spokenAt: 1_790_000_012_000,
        },
        turns: [{ name: "Grace", text: "No launch before the audit." }],
      });

      expect(getContentStatus(documentNode([callQuote])).isEmpty).toBe(false);
      expect(getContentStatus(documentNode([callQuote])).ready).toBe(true);
    });

    it("marks content holding only quotes as empty", () => {
      const quote = quoteNode({
        source: { kind: "reply", id: "reply-1" },
        anchor: { exact: "Ship it", prefix: "", suffix: "", start: 0 },
        content: [textParagraphNode("Ship it")],
      });

      expect(getContentStatus(documentNode([quote, textParagraphNode("  ")]))).toStrictEqual({
        hasInteractive: true,
        hasPlaceholder: false,
        isEmpty: true,
        ready: false,
      });
      expect(getContentStatus(documentNode([quote, textParagraphNode("Agreed")])).ready).toBe(true);
    });

    it("marks interactive non-placeholder content as ready", () => {
      expect(getContentStatus(documentNode([{ type: "image" }]))).toStrictEqual({
        hasInteractive: true,
        hasPlaceholder: false,
        isEmpty: false,
        ready: true,
      });
    });
  });

  describe("trimJsonContent", () => {
    it("removes leading and trailing empty paragraphs", () => {
      expect(
        trimJsonContent(
          documentNode([
            textParagraphNode("   "),
            textParagraphNode("  Keep me  "),
            { content: [{ type: "hardBreak" }], type: "paragraph" },
          ]),
        ),
      ).toStrictEqual(documentNode([textParagraphNode("Keep me")]));
    });

    it("preserves non-empty interior blocks", () => {
      expect(
        trimJsonContent(
          documentNode([
            textParagraphNode(" First "),
            textParagraphNode("   "),
            textParagraphNode(" Last "),
          ]),
        ),
      ).toStrictEqual(
        documentNode([
          textParagraphNode("First "),
          textParagraphNode("   "),
          textParagraphNode(" Last"),
        ]),
      );
    });

    it("keeps the space after marked text when trimming the last block", () => {
      const linked: JSONContent = {
        marks: [{ attrs: { href: "https://example.com" }, type: "link" }],
        text: "embedding distribution",
        type: "text",
      };

      expect(
        trimJsonContent(
          documentNode([
            {
              content: [
                { text: "tweaking the ", type: "text" },
                linked,
                { text: " for Meilisearch  ", type: "text" },
              ],
              type: "paragraph",
            },
          ]),
        ),
      ).toStrictEqual(
        documentNode([
          {
            content: [
              { text: "tweaking the ", type: "text" },
              linked,
              { text: " for Meilisearch", type: "text" },
            ],
            type: "paragraph",
          },
        ]),
      );
    });

    it("does not mutate the input content", () => {
      const input = documentNode([
        textParagraphNode("  Keep me  "),
        textParagraphNode("  Trailing  "),
      ]);

      trimJsonContent(input);

      expect(input).toStrictEqual(
        documentNode([textParagraphNode("  Keep me  "), textParagraphNode("  Trailing  ")]),
      );
    });

    it("accepts deep-frozen documents without mutating them", () => {
      const deepFreeze = (node: JSONContent): JSONContent => {
        node.content?.forEach(deepFreeze);
        return Object.freeze(node);
      };
      const frozen = deepFreeze(
        documentNode([textParagraphNode("  Keep me  "), textParagraphNode("   ")]),
      );

      expect(trimJsonContent(frozen)).toStrictEqual(documentNode([textParagraphNode("Keep me")]));
      expect(frozen).toStrictEqual(
        documentNode([textParagraphNode("  Keep me  "), textParagraphNode("   ")]),
      );
    });
  });

  describe("buildDocFromText", () => {
    it("splits lines into paragraphs and keeps blank lines as empty paragraphs", () => {
      expect(buildDocFromText("First\n\nLast")).toStrictEqual(
        documentNode([
          textParagraphNode("First"),
          { type: "paragraph" },
          textParagraphNode("Last"),
        ]),
      );
    });

    it("builds a single empty paragraph from empty text", () => {
      expect(buildDocFromText("")).toStrictEqual(documentNode([{ type: "paragraph" }]));
    });
  });
});
