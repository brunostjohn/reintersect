import type { Prisma } from "@reintersect/database";
import type { Option } from "effect";
import type { ChatEntryRow } from "./chatRows";
import { Data, Schema } from "effect";

export class CircleUnavailableError extends Schema.TaggedError<CircleUnavailableError>()(
  "CircleUnavailableError",
  { guidance: Schema.String, message: Schema.String },
) {}

export class ChatMessageNotFoundError extends Schema.TaggedError<ChatMessageNotFoundError>()(
  "ChatMessageNotFoundError",
  { messageId: Schema.String, guidance: Schema.String, message: Schema.String },
) {}

export class CircleReadInputError extends Schema.TaggedError<CircleReadInputError>()(
  "CircleReadInputError",
  { guidance: Schema.String, message: Schema.String },
) {}

export const ChatReadFrom = Schema.Literal("latest", "lastRead", "time", "message");

export type ChatReadFrom = typeof ChatReadFrom.Type;

export const ChatReadDirection = Schema.Literal("before", "after", "around");

export type ChatReadDirection = typeof ChatReadDirection.Type;

export interface ReadableCircle {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly kind: "chat" | "posts";
}

export interface ChatScope {
  readonly circle: ReadableCircle;
  readonly entryWhere: Prisma.CircleStreamEntryWhereInput;
  readonly sharedOnly: boolean;
}

export type ChatSide = "before" | "after";

export type ChatAnchor = Data.TaggedEnum<{
  Latest: Record<never, never>;
  Bounded: {
    readonly before: Prisma.CircleStreamEntryWhereInput;
    readonly after: Prisma.CircleStreamEntryWhereInput;
    readonly center: Option.Option<ChatEntryRow>;
  };
}>;

export const ChatAnchor = Data.taggedEnum<ChatAnchor>();

export type ChatStart = Data.TaggedEnum<{
  Latest: Record<never, never>;
  LastRead: Record<never, never>;
  Time: { readonly since: Date };
  Message: { readonly messageId: string };
}>;

export const ChatStart = Data.taggedEnum<ChatStart>();
