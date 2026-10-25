import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import {
  documentNode,
  paragraphNode,
  textNode,
  VOICE_MEMO,
  voiceMemoAttrsOption,
  voiceMemoText,
} from "@reintersect/tiptap/isomorphic";
import { Array, HashMap, Match, Option, Schema, String } from "effect";
import { isNodeOf, linkedText, stringAttr, webUrlAttr } from "#connect/chat/standInNodes";

export const DISCORD_MAX_UNBROKEN_RUN = 600;

const ELLIPSIS = "…";

const TEXT_BLOCKS: ReadonlyArray<string> = ["paragraph", "heading"];

const CONTAINER_BLOCKS: ReadonlyArray<string> = [
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "quote",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
];

const RENDERED_BLOCKS: ReadonlyArray<string> = [
  "codeBlock",
  "poll",
  "referenceBlock",
  "integrationBlock",
  "image",
  "file",
  "video",
  "horizontalRule",
  "imagePlaceholder",
  "filePlaceholder",
  "videoPlaceholder",
];

const RENDERED_INLINE: ReadonlyArray<string> = [
  "hardBreak",
  "mention",
  "customEmoji",
  "externalReference",
  "videoMoment",
];

const VISIBLE_LEAVES: ReadonlyArray<string> = [
  "mention",
  "customEmoji",
  "externalReference",
  "referenceBlock",
  "image",
  "file",
  "video",
  "videoMoment",
  "poll",
  "quote",
  "integrationBlock",
];

const AgentBlockKindSchema = Schema.Struct({ kind: Schema.Literal("run", "decision", "chat") });

const AGENT_BLOCK_LABELS = {
  run: m.connect_chat_stand_in_agent_run,
  decision: m.connect_chat_stand_in_decision_draft,
  chat: m.connect_chat_stand_in_agent_chat,
} as const;

const LONG_RUN = new RegExp(`\\S{${DISCORD_MAX_UNBROKEN_RUN + 1},}`, "gu");

const cutLongRuns = (text: string) =>
  text.replace(
    LONG_RUN,
    (run) =>
      `${Array.join(Array.take(Array.fromIterable(run), DISCORD_MAX_UNBROKEN_RUN), "")}${ELLIPSIS}`,
  );

export interface WithStandInsOptions {
  readonly document: JSONContent;
  readonly viewUrl: string;
  readonly provider: ConnectChatProvider;
  readonly voiceMemos: HashMap.HashMap<string, string>;
}

type StandInContext = Omit<WithStandInsOptions, "document">;

const viewLink = (viewUrl: string) => linkedText(m.connect_chat_stand_in_view(), viewUrl);

const standInLine = (label: string, viewUrl: string) =>
  paragraphNode([textNode(`${label} · `), viewLink(viewUrl)]);

const agentBlockLabel = ({ attrs }: JSONContent) =>
  Option.match(Schema.decodeUnknownOption(AgentBlockKindSchema)(attrs), {
    onNone: () => m.connect_chat_stand_in_other(),
    onSome: ({ kind }) => AGENT_BLOCK_LABELS[kind](),
  });

const mediaPlaceholderLine = ({ attrs }: JSONContent, viewUrl: string) =>
  Option.match(webUrlAttr(attrs, "url"), {
    onNone: () => standInLine(m.connect_chat_stand_in_other(), viewUrl),
    onSome: (url) => paragraphNode([linkedText(url, url)]),
  });

const voiceMemoLine = ({ attrs }: JSONContent, { voiceMemos, viewUrl }: StandInContext) =>
  standInLine(
    Option.match(voiceMemoAttrsOption(attrs), {
      onNone: () => m.connect_chat_stand_in_other(),
      onSome: (memo) =>
        Option.getOrElse(HashMap.get(voiceMemos, memo.id), () => voiceMemoText(memo)),
    }),
    viewUrl,
  );

const hasEmojiName = ({ attrs }: JSONContent) => Option.isSome(stringAttr(attrs, "name"));

const standInInline =
  ({ viewUrl, provider }: StandInContext) =>
  (node: JSONContent) =>
    Match.value(node.type ?? "").pipe(
      Match.withReturnType<ReadonlyArray<JSONContent>>(),
      Match.when("text", () => [
        provider === "discord" ? { ...node, text: cutLongRuns(node.text ?? "") } : node,
      ]),
      Match.when("emoji", () => (hasEmojiName(node) ? [node] : [])),
      Match.when(isNodeOf(RENDERED_INLINE), () => [node]),
      Match.orElse(() => [linkedText(m.connect_chat_stand_in_other(), viewUrl)]),
    );

const standInBlock =
  (context: StandInContext) =>
  (node: JSONContent): JSONContent =>
    Match.value(node.type ?? "").pipe(
      Match.withReturnType<JSONContent>(),
      Match.when(isNodeOf(TEXT_BLOCKS), () => ({
        ...node,
        content: Array.flatMap(node.content ?? [], standInInline(context)),
      })),
      Match.when(isNodeOf(CONTAINER_BLOCKS), () => ({
        ...node,
        content: Array.map(node.content ?? [], standInBlock(context)),
      })),
      Match.when(isNodeOf(RENDERED_BLOCKS), () => node),
      Match.when("mediaPlaceholder", () => mediaPlaceholderLine(node, context.viewUrl)),
      Match.when("agentBlock", () => standInLine(agentBlockLabel(node), context.viewUrl)),
      Match.when(VOICE_MEMO, () => voiceMemoLine(node, context)),
      Match.when("details", () =>
        standInLine(m.connect_chat_stand_in_collapsed_section(), context.viewUrl),
      ),
      Match.orElse(() => standInLine(m.connect_chat_stand_in_other(), context.viewUrl)),
    );

export const withStandIns = ({ document, ...context }: WithStandInsOptions) => ({
  ...document,
  content: Array.map(document.content ?? [], standInBlock(context)),
});

export const hasVisibleContent = (node: JSONContent): boolean =>
  Match.value(node.type ?? "").pipe(
    Match.when("text", () => String.isNonEmpty(String.trim(node.text ?? ""))),
    Match.when("emoji", () => hasEmojiName(node)),
    Match.when(isNodeOf(VISIBLE_LEAVES), () => true),
    Match.orElse(() => Array.some(node.content ?? [], hasVisibleContent)),
  );

export const messageStandIn = (viewUrl: string) =>
  documentNode([
    paragraphNode([textNode(`${m.connect_chat_stand_in_message()} `), viewLink(viewUrl)]),
  ]);

export interface StandInDocumentOptions extends WithStandInsOptions {
  readonly titled: boolean;
}

export const standInDocument = ({ titled, ...options }: StandInDocumentOptions) => {
  const shown = withStandIns(options);

  return titled || hasVisibleContent(shown) ? shown : messageStandIn(options.viewUrl);
};
