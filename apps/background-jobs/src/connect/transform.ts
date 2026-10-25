import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { SharedDocumentScope } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { PeerCopies } from "#connect/copies/types";
import { createHash } from "node:crypto";
import {
  customEmojiShortcode,
  documentNode,
  paragraphNode,
  textNode,
  VOICE_MEMO,
  voiceMemoAttrsOption,
  voiceMemoText,
} from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { convertToPlainText, sanitizeSharedDocument } from "@reintersect/tiptap/server";
import {
  Array,
  Effect,
  HashMap,
  Match,
  Option,
  Order,
  Predicate,
  pipe,
  Record,
  String,
} from "effect";
import { documentVoiceMemoStandIns } from "#voiceMemos/headlines";

const ASSET_LABELS = { image: "Image", file: "File", video: "Video" } as const;

const PARAGRAPH_BREAK = /\n{2,}/u;

const WEB_URL = /^https?:\/\//u;

const attr = (node: JSONContent, key: string) =>
  pipe(
    Option.fromNullable(node.attrs?.[key]),
    Option.filter(Predicate.isString),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
  );

const firstAttr = (node: JSONContent, keys: ReadonlyArray<string>) =>
  Option.firstSomeOf(Array.map(keys, (key) => attr(node, key)));

const isAssetNode = (type: string): type is keyof typeof ASSET_LABELS =>
  Object.hasOwn(ASSET_LABELS, type);

const peerCopy = (copies: PeerCopies, originId: Option.Option<string>) =>
  Option.flatMap(originId, (id) => HashMap.get(copies.targets, id));

const isRemoteImage = (node: JSONContent) =>
  node.type === "image" &&
  Option.isNone(attr(node, "id")) &&
  Option.exists(attr(node, "src"), (src) => WEB_URL.test(src));

interface PeerTransform {
  readonly copies: PeerCopies;
  readonly voiceMemos: HashMap.HashMap<string, string>;
}

const voiceMemoStandIn = (voiceMemos: PeerTransform["voiceMemos"], node: JSONContent) =>
  Option.match(voiceMemoAttrsOption(node.attrs), {
    onNone: () => [],
    onSome: (attrs) => [
      paragraphNode([
        textNode(Option.getOrElse(HashMap.get(voiceMemos, attrs.id), () => voiceMemoText(attrs))),
      ]),
    ],
  });

const transformNode =
  (transform: PeerTransform) =>
  (node: JSONContent): ReadonlyArray<JSONContent> =>
    Match.value(node.type ?? "").pipe(
      Match.when("customEmoji", () =>
        Option.match(attr(node, "name"), {
          onNone: () => [],
          onSome: (name) => [textNode(customEmojiShortcode(name), node.marks)],
        }),
      ),
      Match.when(VOICE_MEMO, () => voiceMemoStandIn(transform.voiceMemos, node)),
      Match.when("videoMoment", () =>
        Option.match(peerCopy(transform.copies, attr(node, "assetId")), {
          onNone: () => [
            textNode(
              Option.getOrElse(attr(node, "label"), () => ASSET_LABELS.video),
              node.marks,
            ),
          ],
          onSome: (assetId) => [{ ...node, attrs: { ...node.attrs, assetId } }],
        }),
      ),
      Match.when(
        () => isRemoteImage(node),
        () => [node],
      ),
      Match.when(isAssetNode, (type) =>
        Option.match(peerCopy(transform.copies, attr(node, "id")), {
          onNone: () => [
            paragraphNode([
              textNode(
                Option.getOrElse(firstAttr(node, ["title", "alt"]), () => ASSET_LABELS[type]),
              ),
            ]),
          ],
          onSome: (id) => [
            { ...node, attrs: { ...node.attrs, id, ...(type === "image" && { src: id }) } },
          ],
        }),
      ),
      Match.orElse(() => [
        Option.match(Option.fromNullable(node.content), {
          onNone: () => node,
          onSome: (content) => ({
            ...node,
            content: Array.flatMap(content, transformNode(transform)),
          }),
        }),
      ]),
    );

const plainTextDocument = (text: string) =>
  documentNode(
    pipe(
      String.split(text, PARAGRAPH_BREAK),
      Array.map(String.trim),
      Array.filter(String.isNonEmpty),
      Array.map((paragraph) => paragraphNode([textNode(paragraph)])),
      Array.match({ onEmpty: () => [paragraphNode()], onNonEmpty: (paragraphs) => paragraphs }),
    ),
  );

export interface TransformForPeerOptions {
  readonly content: JSONContent;
  readonly type: TiptapContentType;
  readonly copies: PeerCopies;
  readonly scope: SharedDocumentScope;
}

export const transformForPeer = Effect.fn("connect.transformForPeer")(function* ({
  content,
  type,
  copies,
  scope,
}: TransformForPeerOptions) {
  const shared = sanitizeSharedDocument(scope, content);
  const voiceMemos = yield* documentVoiceMemoStandIns({
    teamId: scope.teamId,
    documents: [shared],
  });
  const transformed = Option.getOrElse(
    Array.head(transformNode({ copies, voiceMemos })(shared)),
    () => documentNode(),
  );

  return yield* validateTiptapDocument({ type, document: transformed }).pipe(
    Effect.catchTag("ParseError", () =>
      convertToPlainText(type, shared).pipe(
        Effect.map(plainTextDocument),
        Effect.catchTag("ConvertToTextError", () =>
          Effect.succeed(documentNode([paragraphNode()])),
        ),
      ),
    ),
  );
});

const canonicalJson = (value: unknown): unknown =>
  Match.value(value).pipe(
    Match.when(Array.isArray, Array.map(canonicalJson)),
    Match.when(Predicate.isRecord, (record) =>
      pipe(
        Record.toEntries(record),
        Array.sort(Order.mapInput(String.Order, ([key]: readonly [string, unknown]) => key)),
        Array.map(([key, entry]) => [key, canonicalJson(entry)] as const),
        Record.fromEntries,
      ),
    ),
    Match.orElse((scalar) => scalar),
  );

export const contentHash = (content: unknown) =>
  createHash("sha256")
    .update(JSON.stringify(canonicalJson(content)))
    .digest("hex");
