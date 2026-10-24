import type { ChatAttachment, ChatBlock, ChatMessage } from "./message.ts";
import { Array, Option, Order, pipe, String } from "effect";
import { DESCRIPTION_MAX } from "./message.ts";

export const MODEL_TEXT_HEAD = 600;

const MEDIA_KINDS: ReadonlyArray<ChatAttachment["kind"]> = ["image", "video", "gif"];

const headOf = (text: string, max: number) => {
  const codePoints = Array.fromIterable(text);

  return codePoints.length > max ? `${Array.join(Array.take(codePoints, max), "")}…` : text;
};

const clipDescription = (text: string) =>
  headOf(text.replace(/\s+/gu, " ").trim(), DESCRIPTION_MAX);

export const describedText = (value: string | null | undefined) =>
  pipe(Option.fromNullable(value), Option.map(clipDescription), Option.filter(String.isNonEmpty));

const attachmentDetail = ({ caption, text }: ChatAttachment) =>
  Array.join(
    Array.getSomes([
      describedText(caption),
      Option.map(describedText(text), (excerpt) => `text: "${excerpt}"`),
    ]),
    "; ",
  );

const attachmentLabel = ({ kind, name }: ChatAttachment) =>
  Array.contains(MEDIA_KINDS, kind) || name === undefined ? kind : `${kind}: ${name}`;

export const attachmentLine = (attachment: ChatAttachment) => {
  const detail = attachmentDetail(attachment);

  return Option.liftPredicate(
    `[${attachmentLabel(attachment)}]${detail === "" ? "" : ` ${detail}`}`,
    () => attachment.kind === "doc" || detail !== "",
  );
};

const blockLine = ({ kind, title, summary }: ChatBlock) => {
  const label = Option.match(describedText(title), {
    onNone: () => `block ${kind}`,
    onSome: (named) => `block ${kind}: ${named}`,
  });

  return Option.match(describedText(summary), {
    onNone: () => `[${label}]`,
    onSome: (detail) => `[${label}] ${detail}`,
  });
};

export const modelText = (message: Pick<ChatMessage, "text" | "attachments" | "blocks">) =>
  Array.join(
    Array.filter(
      [
        headOf(message.text, MODEL_TEXT_HEAD),
        ...Array.filterMap(message.attachments, attachmentLine),
        ...Array.map(message.blocks ?? [], blockLine),
      ],
      String.isNonEmpty,
    ),
    "\n",
  );

export const byCreatedAt = Order.mapInput(
  Order.number,
  ({ createdAt }: Pick<ChatMessage, "createdAt">) => Date.parse(createdAt),
);

export const sortByCreatedAt = <A extends Pick<ChatMessage, "createdAt">>(
  messages: ReadonlyArray<A>,
) => Array.sort(messages, byCreatedAt);
