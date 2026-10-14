import type { ChatMessage } from "./message.ts";
import { Array, Order } from "effect";

export const MODEL_TEXT_HEAD = 600;

const docLine = ({ name, caption }: ChatMessage["attachments"][number]) =>
  `[doc${name === undefined ? "" : `: ${name}`}]${caption === undefined ? "" : ` ${caption}`}`;

const headOf = (text: string) => {
  const codePoints = Array.fromIterable(text);

  return codePoints.length > MODEL_TEXT_HEAD
    ? `${Array.join(Array.take(codePoints, MODEL_TEXT_HEAD), "")}…`
    : text;
};

export const modelText = (message: Pick<ChatMessage, "text" | "attachments">) => {
  const head = headOf(message.text);
  const docs = Array.map(
    Array.filter(message.attachments, ({ kind }) => kind === "doc"),
    docLine,
  );

  return Array.join(
    Array.filter([head, ...docs], (part) => part !== ""),
    "\n",
  );
};

export const byCreatedAt = Order.mapInput(
  Order.number,
  ({ createdAt }: Pick<ChatMessage, "createdAt">) => Date.parse(createdAt),
);

export const sortByCreatedAt = <A extends Pick<ChatMessage, "createdAt">>(
  messages: ReadonlyArray<A>,
) => Array.sort(messages, byCreatedAt);
