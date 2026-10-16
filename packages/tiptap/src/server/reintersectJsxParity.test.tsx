/** @jsxImportSource @reintersect/jsx */

import type { ReintersectDocumentNode } from "@reintersect/jsx/internal";
import type { JSONContent } from "@tiptap/core";
import { createRequire } from "node:module";
import {
  ReintersectCodeBlockLanguages as ReintersectApiCodeBlockLanguages,
  ReintersectEmojiNames as ReintersectApiEmojiNames,
  ReintersectMimeTypes as ReintersectApiMimeTypes,
} from "@reintersect/api";
import { ReintersectEmojiCharacters as ReintersectApiEmojiCharacters } from "@reintersect/api/server";
import {
  Blockquote,
  Bold,
  Code,
  CodeBlock,
  CustomEmoji,
  Document,
  Emoji,
  File,
  HardBreak,
  Heading,
  HorizontalRule,
  Image,
  Italic,
  Link,
  ListItem,
  Mention,
  OrderedList,
  Paragraph,
  Quote,
  Reference,
  ReintersectCodeBlockLanguages,
  ReintersectEmojiNames,
  ReintersectMimeTypes,
  Strike,
  Table,
  TableCell,
  TableHeader,
  TableRow,
  Underline,
  UnorderedList,
  Video,
  VideoMoment,
} from "@reintersect/jsx";
import {
  decodeReintersectDocumentNode,
  inspectReintersectDocumentInput,
  REINTERSECT_PLAIN_DOCUMENT_NODE_TYPES,
  ReintersectEmojiCharacters,
  renderReintersect,
} from "@reintersect/jsx/internal";
import { getSchema } from "@tiptap/core";
import { emojis } from "@tiptap/extension-emoji";
import { Array, Effect, Match, Order, pipe } from "effect";
import { common } from "lowlight";
import mimeDatabase from "mime-db/db.json";
import { describe, expect, it } from "vitest";
import { isLanguageRegistered, lowlight } from "#isomorphic/codeBlock/lowlight.ts";
import { parseExternalReferenceUrl } from "#isomorphic/externalReference/attrs.ts";
import { validateTiptapDocument } from "#isomorphic/validators.ts";
import { getServerExtensions } from "./extensions";

interface TrustedMentionMetadata {
  readonly contextLabel: string | null;
  readonly emoji: string | null;
  readonly text: string;
}

const IMAGE_SOURCE = new Uint8Array([137, 80, 78, 71]);
const FILE_SOURCE = new Uint8Array([37, 80, 68, 70]);
const GITHUB_PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/1";
const QUOTE_ANCHOR = { exact: "Ship it", prefix: "", start: 0, suffix: "" };

const EXPECTED_EXTENDED_NODE_TYPES = [
  "customEmoji",
  "doc",
  "externalReference",
  "paragraph",
  "quote",
  "referenceBlock",
  "table",
  "tableCell",
  "tableHeader",
  "tableRow",
  "text",
  "video",
  "videoMoment",
];

const EXPECTED_RICH_NODE_TYPES = [
  "blockquote",
  "bulletList",
  "codeBlock",
  "doc",
  "emoji",
  "file",
  "hardBreak",
  "heading",
  "horizontalRule",
  "image",
  "listItem",
  "mention",
  "orderedList",
  "paragraph",
  "text",
];

const EXPECTED_RICH_MARK_TYPES = ["bold", "code", "italic", "link", "strike", "underline"];

const TRUSTED_MENTION_METADATA = new Map<string, TrustedMentionMetadata>([
  ["person:person-1", { contextLabel: null, emoji: null, text: "Ada Lovelace" }],
  ["circle:circle-1", { contextLabel: "Circle", emoji: "🧭", text: "Platform" }],
  ["circle:circle-2", { contextLabel: "Circle", emoji: "📣", text: "All Hands" }],
  ["conversation:conversation-1", { contextLabel: "Platform", emoji: "🚀", text: "Launch plan" }],
]);

const CIRCLE_MENTION_IDS_BY_SLUG = new Map([["all-hands", "circle-2"]]);

const makeRichDocument = () => (
  <Document>
    <Heading level={2}>Release notes</Heading>
    <Paragraph>
      <Bold>bold</Bold> <Italic>italic</Italic> <Strike>strike</Strike>{" "}
      <Underline>underline</Underline> <Code>inline code</Code>{" "}
      <Link href="https://reintersect.com/updates" title="Product updates">
        linked
      </Link>
      <HardBreak />
      <Emoji name="rocket" /> <Mention type="person" id="person-1" />{" "}
      <Mention type="circle" id="circle-1" /> <Mention type="circle" slug="all-hands" />{" "}
      <Mention type="conversation" id="conversation-1" />
    </Paragraph>
    <Blockquote>
      <Paragraph>Quoted context</Paragraph>
    </Blockquote>
    <UnorderedList>
      <ListItem>
        <Paragraph>Bullet item</Paragraph>
      </ListItem>
    </UnorderedList>
    <OrderedList start={3}>
      <ListItem>
        <Paragraph>Numbered item</Paragraph>
      </ListItem>
    </OrderedList>
    <CodeBlock language="typescript">const answer = 42;</CodeBlock>
    <HorizontalRule />
    <Image
      source={IMAGE_SOURCE}
      type="image/png"
      name="architecture.png"
      alt="Architecture diagram"
    />
    <File source={FILE_SOURCE} type="application/pdf" name="release-notes.pdf" />
  </Document>
);

const makeInferredParagraphDocument = () => (
  <Document>
    {"Root "}
    <Bold>content</Bold>
    <Blockquote>{"Quoted context"}</Blockquote>
    <UnorderedList>
      <ListItem>{"Inline item"}</ListItem>
      <ListItem>
        <Heading level={2}>Block-first item</Heading>
      </ListItem>
    </UnorderedList>
  </Document>
);

const requireGithubReference = () => {
  const reference = parseExternalReferenceUrl(GITHUB_PULL_REQUEST_URL);
  if (!reference) {
    throw new Error("The GitHub fixture URL must parse as a reference.");
  }
  return reference;
};

const makeExtendedDocument = () => {
  const { identifier, url } = requireGithubReference();

  return (
    <Document>
      <Paragraph>
        Watch <VideoMoment assetId="video-1" timeMs={42_000} label="Demo" />{" "}
        <CustomEmoji id="emoji-1" name="shipit" />{" "}
        <Reference provider="github" identifier={identifier} url={url} />{" "}
        <Reference display="link" provider="github" identifier={identifier} url={url} />
      </Paragraph>
      <Video assetId="video-1" />
      <Reference display="block" provider="github" identifier={identifier} url={url} />
      <Quote source={{ id: "post-1", kind: "post" }} anchor={QUOTE_ANCHOR}>
        Ship it
      </Quote>
      <Table>
        <TableRow>
          <TableHeader>Owner</TableHeader>
          <TableHeader align="right">Status</TableHeader>
        </TableRow>
        <TableRow>
          <TableCell colspan={2}>
            Ada <Bold>done</Bold>
          </TableCell>
        </TableRow>
      </Table>
    </Document>
  );
};

const flattenNodes = <Node extends { readonly content?: ReadonlyArray<Node> }>(
  node: Node,
): ReadonlyArray<Node> =>
  pipe(node.content ?? [], Array.flatMap(flattenNodes), Array.prepend(node));

const uniqueSorted = (values: ReadonlyArray<string>) => [...new Set(values)].sort();

const requireAttrs = (node: ReintersectDocumentNode) => {
  if (!node.attrs) {
    throw new Error(`${node.type} must have attributes before fixture resolution.`);
  }
  return node.attrs;
};

const requireStringAttr = (node: ReintersectDocumentNode, name: string) => {
  const value = requireAttrs(node)[name];
  if (typeof value !== "string") {
    throw new Error(`${node.type}.${name} must be a string before fixture resolution.`);
  }
  return value;
};

const getBinarySize = (source: unknown) => {
  if (source instanceof Uint8Array || source instanceof ArrayBuffer) {
    return source.byteLength;
  }
  if (
    typeof source === "object" &&
    source !== null &&
    "size" in source &&
    typeof source.size === "number"
  ) {
    return source.size;
  }
  throw new Error("Asset source must expose its binary size before fixture resolution.");
};

const resolveMentionId = (node: ReintersectDocumentNode, itemType: string) => {
  const attrs = requireAttrs(node);
  if (typeof attrs.id === "string") {
    return attrs.id;
  }
  if (itemType !== "circle" || typeof attrs.slug !== "string") {
    throw new Error(`${node.type} must have an ID or circle slug before fixture resolution.`);
  }
  const id = CIRCLE_MENTION_IDS_BY_SLUG.get(attrs.slug);
  if (id === undefined) {
    throw new Error(`Missing circle fixture for slug ${attrs.slug}.`);
  }
  return id;
};

const resolveMentionAttrs = (node: ReintersectDocumentNode) => {
  const itemType = requireStringAttr(node, "itemType");
  const id = resolveMentionId(node, itemType);
  const metadata = TRUSTED_MENTION_METADATA.get(`${itemType}:${id}`);
  if (!metadata) {
    throw new Error(`Missing trusted mention fixture for ${itemType}:${id}.`);
  }
  return {
    id,
    ...metadata,
    itemType: itemType === "conversation" ? "post" : itemType,
  };
};

const resolveAssetAttrs = (node: ReintersectDocumentNode) => {
  const attrs = requireAttrs(node);
  const name = requireStringAttr(node, "name");
  const mimeType = requireStringAttr(node, "type");

  if (node.type === "image") {
    getBinarySize(attrs.source);
    const { alt } = attrs;
    if (alt !== null && typeof alt !== "string") {
      throw new Error("image.alt must be a string or null before fixture resolution.");
    }
    return {
      alt,
      height: null,
      id: "resolved-image-1",
      src: null,
      title: name,
      width: null,
    };
  }

  return {
    id: "resolved-file-1",
    size: getBinarySize(attrs.source),
    title: name,
    type: mimeType,
  };
};

const resolveVideoAttrs = (node: ReintersectDocumentNode) => ({
  aspectRatio: "16:9",
  durationMs: 90_000,
  id: requireStringAttr(node, "id"),
  size: 2048,
  title: "demo.mp4",
  type: "video/mp4",
});

const resolveForPersistedSchema = (node: ReintersectDocumentNode): JSONContent => {
  const attrs = Match.value(node.type).pipe(
    Match.when("mention", () => resolveMentionAttrs(node)),
    Match.when("video", () => resolveVideoAttrs(node)),
    Match.when(
      (type) => type === "image" || type === "file",
      () => resolveAssetAttrs(node),
    ),
    Match.orElse(() => (node.attrs === undefined ? undefined : { ...node.attrs })),
  );

  return {
    type: node.type,
    ...(attrs === undefined ? {} : { attrs }),
    ...(node.content === undefined ? {} : { content: node.content.map(resolveForPersistedSchema) }),
    ...(node.marks === undefined
      ? {}
      : {
          marks: node.marks.map((mark) => ({
            type: mark.type,
            ...(mark.attrs === undefined ? {} : { attrs: { ...mark.attrs } }),
          })),
        }),
    ...(node.text === undefined ? {} : { text: node.text }),
  };
};

const require = createRequire(import.meta.url);
const lowlightRequire = createRequire(require.resolve("lowlight"));
const highlight = lowlightRequire("highlight.js/lib/core");

const getCodeBlockLanguageAliases = () =>
  pipe(
    Object.entries(common),
    Array.flatMap(([name, definition]) => {
      const { aliases = [] } = definition(highlight);
      if (
        !globalThis.Array.isArray(aliases) ||
        Array.some(aliases, (alias) => typeof alias !== "string")
      ) {
        throw new Error(`${name} aliases must be strings.`);
      }
      return aliases;
    }),
  );

describe("Reintersect JSX server schema parity", () => {
  it("keeps generated document catalogs aligned with the configured registries", () => {
    const codeBlockLanguages = [
      ...lowlight.listLanguages(),
      ...getCodeBlockLanguageAliases(),
    ].toSorted();
    const emojiNames = emojis.map(({ name }) => name).toSorted();
    const normalizableEmojiNames = pipe(
      emojis,
      Array.filter(({ name }) => !name.startsWith("regional_indicator_")),
      Array.map(({ name }) => name),
      Array.sort(Order.string),
    );
    const mimeTypes = Object.keys(mimeDatabase).toSorted();

    expect(Object.isFrozen(ReintersectCodeBlockLanguages)).toBe(true);
    expect(Object.isFrozen(ReintersectEmojiNames)).toBe(true);
    expect(Object.isFrozen(ReintersectEmojiCharacters)).toBe(true);
    expect(Object.isFrozen(ReintersectMimeTypes)).toBe(true);
    expect(ReintersectCodeBlockLanguages).toStrictEqual(codeBlockLanguages);
    expect(ReintersectApiCodeBlockLanguages).toStrictEqual(ReintersectCodeBlockLanguages);
    expect(ReintersectCodeBlockLanguages.every(isLanguageRegistered)).toBe(true);
    expect(ReintersectEmojiNames).toStrictEqual(emojiNames);
    expect(ReintersectApiEmojiNames).toStrictEqual(ReintersectEmojiNames);
    expect(
      pipe(
        ReintersectEmojiCharacters,
        Array.map(([name]) => name),
      ),
    ).toStrictEqual(normalizableEmojiNames);
    expect(ReintersectApiEmojiCharacters).toStrictEqual(ReintersectEmojiCharacters);
    expect(ReintersectEmojiCharacters).toContainEqual(["heart", "❤️"]);
    expect(ReintersectEmojiCharacters).toContainEqual(["joy", "😂"]);
    expect(ReintersectMimeTypes).toStrictEqual(mimeTypes);
    expect(ReintersectApiMimeTypes).toStrictEqual(ReintersectMimeTypes);
  });

  it("normalizes verbatim emoji into nodes accepted by the canonical reply schema", async () => {
    const input = await Effect.runPromise(
      renderReintersect(
        <Document>
          <Paragraph>😂 ❤️ 🇮🇪 👨‍👩‍👧‍👦 1️⃣</Paragraph>
          <CodeBlock language="typescript">const face = "😂";</CodeBlock>
        </Document>,
      ),
    );
    const unresolved = inspectReintersectDocumentInput(input);

    expect(unresolved.content).toStrictEqual([
      {
        content: [
          { attrs: { name: "joy" }, type: "emoji" },
          { text: " ", type: "text" },
          { attrs: { name: "heart" }, type: "emoji" },
          { text: " ", type: "text" },
          { attrs: { name: "ireland" }, type: "emoji" },
          { text: " ", type: "text" },
          { attrs: { name: "family_man_woman_girl_boy" }, type: "emoji" },
          { text: " ", type: "text" },
          { attrs: { name: "one" }, type: "emoji" },
        ],
        type: "paragraph",
      },
      {
        attrs: { language: "typescript" },
        content: [{ text: 'const face = "😂";', type: "text" }],
        type: "codeBlock",
      },
    ]);

    const schema = getSchema(getServerExtensions({ type: "comments" }));
    const persisted = resolveForPersistedSchema(unresolved);
    const document = schema.nodeFromJSON(persisted);

    expect(() => document.check()).not.toThrow();
    expect(document.toJSON()).toEqual(persisted);
  });

  it("renders a rich reply accepted by the canonical reply schema", async () => {
    const input = await Effect.runPromise(renderReintersect(makeRichDocument()));
    const unresolved = inspectReintersectDocumentInput(input);
    const nodes = flattenNodes(unresolved);

    expect(uniqueSorted(nodes.map(({ type }) => type))).toStrictEqual(EXPECTED_RICH_NODE_TYPES);
    expect(
      uniqueSorted(nodes.flatMap(({ marks }) => marks?.map(({ type }) => type) ?? [])),
    ).toStrictEqual(EXPECTED_RICH_MARK_TYPES);
    expect(nodes.filter(({ type }) => type === "mention").map(({ attrs }) => attrs)).toStrictEqual([
      { contextLabel: null, emoji: null, id: "person-1", itemType: "person", text: null },
      { contextLabel: null, emoji: null, id: "circle-1", itemType: "circle", text: null },
      { contextLabel: null, emoji: null, itemType: "circle", slug: "all-hands", text: null },
      {
        contextLabel: null,
        emoji: null,
        id: "conversation-1",
        itemType: "conversation",
        text: null,
      },
    ]);
    expect(nodes.find(({ type }) => type === "image")?.attrs).toStrictEqual({
      alt: "Architecture diagram",
      name: "architecture.png",
      source: IMAGE_SOURCE,
      type: "image/png",
    });
    expect(nodes.find(({ type }) => type === "file")?.attrs).toStrictEqual({
      name: "release-notes.pdf",
      source: FILE_SOURCE,
      type: "application/pdf",
    });

    const schema = getSchema(getServerExtensions({ type: "comments" }));
    const persisted = resolveForPersistedSchema(unresolved);
    const persistedMentions = pipe(
      flattenNodes(persisted),
      Array.filter(({ type }) => type === "mention"),
      Array.map(({ attrs }) => attrs ?? {}),
    );

    expect(
      pipe(
        persistedMentions,
        Array.every((attrs) => !Object.hasOwn(attrs, "slug")),
      ),
    ).toBe(true);
    expect(persistedMentions).toContainEqual({
      contextLabel: "Circle",
      emoji: "📣",
      id: "circle-2",
      itemType: "circle",
      text: "All Hands",
    });
    const document = schema.nodeFromJSON(persisted);
    expect(() => document.check()).not.toThrow();
    expect(document.toJSON()).toEqual(persisted);
  });

  it("renders inferred paragraphs accepted by the canonical reply schema", async () => {
    const input = await Effect.runPromise(renderReintersect(makeInferredParagraphDocument()));
    const unresolved = inspectReintersectDocumentInput(input);

    expect(unresolved.content).toStrictEqual([
      {
        content: [
          { text: "Root ", type: "text" },
          { marks: [{ type: "bold" }], text: "content", type: "text" },
        ],
        type: "paragraph",
      },
      {
        content: [{ content: [{ text: "Quoted context", type: "text" }], type: "paragraph" }],
        type: "blockquote",
      },
      {
        content: [
          {
            content: [{ content: [{ text: "Inline item", type: "text" }], type: "paragraph" }],
            type: "listItem",
          },
          {
            content: [
              { type: "paragraph" },
              {
                attrs: { level: 2 },
                content: [{ text: "Block-first item", type: "text" }],
                type: "heading",
              },
            ],
            type: "listItem",
          },
        ],
        type: "bulletList",
      },
    ]);

    const schema = getSchema(getServerExtensions({ type: "comments" }));
    const persisted = resolveForPersistedSchema(unresolved);
    const document = schema.nodeFromJSON(persisted);

    expect(() => document.check()).not.toThrow();
    expect(document.toJSON()).toEqual(persisted);
  });

  it("renders video, moment, emoji, reference, quote, and table kinds accepted by the reply schema", async () => {
    const input = await Effect.runPromise(renderReintersect(makeExtendedDocument()));
    const unresolved = inspectReintersectDocumentInput(input);
    const schema = getSchema(getServerExtensions({ type: "comments" }));
    const persisted = resolveForPersistedSchema(unresolved);
    const document = schema.nodeFromJSON(persisted);

    expect(uniqueSorted(flattenNodes(unresolved).map(({ type }) => type))).toStrictEqual(
      EXPECTED_EXTENDED_NODE_TYPES,
    );
    expect(() => document.check()).not.toThrow();
    expect(document.toJSON()).toEqual(persisted);
    await expect(
      Effect.runPromise(validateTiptapDocument({ type: "comments", document: persisted })),
    ).resolves.toEqual(persisted);
    await expect(Effect.runPromise(decodeReintersectDocumentNode(persisted))).resolves.toEqual(
      persisted,
    );
  });

  it("keeps the typed document schema's plain node types in the reply schema", () => {
    const schema = getSchema(getServerExtensions({ type: "comments" }));

    expect(
      REINTERSECT_PLAIN_DOCUMENT_NODE_TYPES.filter((type) => !(type in schema.nodes)),
    ).toStrictEqual([]);
  });
});
