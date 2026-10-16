import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ChatStagedAttachment } from "#connect/chat/types";
import { m } from "@reintersect/copy/messages";
import { paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Array, Option, Predicate, pipe } from "effect";

const UPLOAD_NODE_TYPES: ReadonlyArray<string> = ["image", "file"];

const PENDING_FILE_COPY: {
  readonly [P in ConnectChatProvider]: (inputs: { name: string }) => string;
} = {
  slack: m.connect_slack_file_pending,
  discord: m.connect_discord_file_pending,
};

const linked = (text: string, href: string) => textNode(text, [{ type: "link", attrs: { href } }]);

export const fileLine = (text: string, href: Option.Option<string>) =>
  paragraphNode([
    Option.match(href, { onNone: () => textNode(text), onSome: (url) => linked(text, url) }),
  ]);

export interface NoticeLineOptions {
  readonly sentence: string;
  readonly action: string;
  readonly href: Option.Option<string>;
}

export const noticeLine = ({ sentence, action, href }: NoticeLineOptions) =>
  paragraphNode(
    Option.match(href, {
      onNone: () => [textNode(sentence)],
      onSome: (url) => [textNode(`${sentence} `), linked(action, url)],
    }),
  );

export const stagedLine = (node: JSONContent): ChatStagedAttachment => ({
  node,
  fileUploadId: Option.none(),
});

const onlyText = (node: JSONContent) =>
  pipe(
    Option.liftPredicate(node, ({ type }) => type === "paragraph"),
    Option.map(({ content }) => content ?? []),
    Option.filter((content) => content.length === 1),
    Option.flatMap(Array.head),
    Option.filter(({ type }) => type === "text"),
  );

const linkHref = ({ marks }: JSONContent) =>
  pipe(
    Array.findFirst(marks ?? [], ({ type }) => type === "link"),
    Option.flatMap(({ attrs }) => Option.fromNullable(attrs?.href)),
    Option.filter(Predicate.isString),
  );

export const isFileLine = (node: JSONContent, href: string) =>
  pipe(onlyText(node), Option.flatMap(linkHref), Option.contains(href));

const isUpload = ({ type, attrs }: JSONContent) =>
  Array.contains(UPLOAD_NODE_TYPES, type ?? "") && Predicate.isString(attrs?.id);

export interface InboundLines {
  readonly originUrl: Option.Option<string>;
  readonly standIn: JSONContent;
}

export const keptOnEdit = (current: JSONContent, originUrl: Option.Option<string>) =>
  Array.filter(
    current.content ?? [],
    (node) => isUpload(node) || Option.exists(originUrl, (href) => isFileLine(node, href)),
  );

export interface PendingFileLineOptions {
  readonly provider: ConnectChatProvider;
  readonly name: string;
  readonly href: Option.Option<string>;
}

export const pendingFileLine = ({ provider, name, href }: PendingFileLineOptions) =>
  fileLine(PENDING_FILE_COPY[provider]({ name }), href);

export interface StagedFile {
  readonly name: string;
  readonly node: JSONContent;
}

export interface WithStagedFilesOptions {
  readonly provider: ConnectChatProvider;
  readonly document: JSONContent;
  readonly staged: ReadonlyArray<StagedFile>;
}

const lineText = (node: JSONContent) =>
  Option.flatMap(onlyText(node), ({ text }) => Option.fromNullable(text));

export const withStagedFiles = ({ provider, document, staged }: WithStagedFilesOptions) => {
  const pendingText = PENDING_FILE_COPY[provider];
  const [, content] = Array.mapAccum(
    document.content ?? [],
    staged,
    (waiting, node): readonly [ReadonlyArray<StagedFile>, JSONContent] =>
      pipe(
        Array.findFirstIndex(waiting, ({ name }) =>
          Option.contains(lineText(node), pendingText({ name })),
        ),
        Option.flatMap((index) =>
          Option.map(
            Array.get(waiting, index),
            (file): readonly [ReadonlyArray<StagedFile>, JSONContent] => [
              Array.remove(waiting, index),
              file.node,
            ],
          ),
        ),
        Option.getOrElse(() => [waiting, node] as const),
      ),
  );

  return { ...document, content };
};
