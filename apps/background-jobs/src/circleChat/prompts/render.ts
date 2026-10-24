import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type { MessageLabel } from "@reintersect/chat-structuring/rules";
import {
  attachmentLine,
  displayName,
  modelText,
  SMALLTALK,
} from "@reintersect/chat-structuring/contract";
import { Array, Option, pipe, Record } from "effect";

export const minuteStamp = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

const joinedOr = (parts: ReadonlyArray<string>, render: (joined: string) => string) =>
  Array.isNonEmptyReadonlyArray(parts) ? render(Array.join(parts, ", ")) : "";

const reactionText = (message: ChatMessage) =>
  joinedOr(
    Array.map(message.reactions, ({ emoji, actorIds }) => `${emoji} ${actorIds.length}`),
    (joined) => ` (reactions: ${joined})`,
  );

const attachmentText = (message: ChatMessage) =>
  joinedOr(
    pipe(
      Array.filter(message.attachments, (attachment) => Option.isNone(attachmentLine(attachment))),
      Array.groupBy(({ kind }) => kind),
      Record.toEntries,
      Array.map(([kind, items]) => (items.length === 1 ? kind : `${items.length} ${kind}s`)),
    ),
    (joined) => ` [${joined}]`,
  );

export interface MessageLineOptions {
  readonly people: People;
  readonly alias: string;
  readonly message: ChatMessage;
  readonly messageAliases: ReadonlyMap<string, string>;
  readonly label: Option.Option<string>;
}

const relationText = ({ message, messageAliases }: MessageLineOptions) =>
  Array.join(
    Array.getSomes([
      Option.map(Option.fromNullable(message.replyToId), (parentId) =>
        Option.getOrElse(
          Option.map(
            Option.fromNullable(messageAliases.get(parentId)),
            (alias) => `replying to ${alias}`,
          ),
          () => "replying to an earlier message",
        ),
      ),
      Option.map(Option.fromNullable(message.threadRootId), () => "in a thread"),
    ]),
    ", ",
  );

export const messageLine = (options: MessageLineOptions) => {
  const { alias, message, label } = options;
  const relation = relationText(options);
  const head = Array.join(
    Array.filter(
      [
        alias,
        minuteStamp(message.createdAt),
        displayName(options.people, message.authorId),
        relation === "" ? "" : `(${relation})`,
        Option.getOrElse(
          Option.map(label, (value) => `[${value}]`),
          () => "",
        ),
      ],
      (part) => part !== "",
    ),
    " ",
  );

  return `${head}: ${modelText(message)}${attachmentText(message)}${reactionText(message)}`;
};

export interface LabelAliasOptions {
  readonly label: Option.Option<MessageLabel>;
  readonly cardAliases: ReadonlyMap<string, string>;
}

export const labelAlias = ({ label, cardAliases }: LabelAliasOptions) =>
  Option.match(label, {
    onNone: () => "unfiled",
    onSome: ({ conversation, provisional }) => {
      if (conversation === SMALLTALK) return SMALLTALK;

      const alias = cardAliases.get(conversation) ?? "another conversation";

      return provisional ? `${alias}, unsure` : alias;
    },
  });
