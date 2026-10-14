import type { ShapeMessage } from "@reintersect/chat-import/channelKind";
import { Array } from "effect";

const MINUTE_MS = 60_000;

const HOUR_MS = 60 * MINUTE_MS;

const STARTED_AT = Date.UTC(2026, 6, 1, 9);

const ANNOUNCEMENT_CHARS = 420;

const CHAT_CHARS = 48;

const REPLY_CHARS = 36;

export interface BroadcastOptions {
  readonly posters: ReadonlyArray<string>;
  readonly posts: number;
  readonly repliers?: ReadonlyArray<string>;
  readonly gapHours?: number;
  readonly startHours?: number;
}

export const broadcast = ({
  posters,
  posts,
  repliers = [],
  gapHours = 26,
  startHours = 0,
}: BroadcastOptions): ReadonlyArray<ShapeMessage> =>
  Array.flatMap(Array.range(0, posts - 1), (index) => {
    const atMs = STARTED_AT + (startHours + index * gapHours) * HOUR_MS;

    return [
      {
        authorId: posters[index % posters.length] ?? "poster",
        atMs,
        isReply: false,
        chars: ANNOUNCEMENT_CHARS,
      },
      ...Array.map(repliers, (authorId, reply) => ({
        authorId,
        atMs: atMs + (reply + 1) * 7 * MINUTE_MS,
        isReply: true,
        chars: REPLY_CHARS,
      })),
    ];
  });

export interface ConversationOptions {
  readonly people: ReadonlyArray<string>;
  readonly messages: number;
  readonly gapMinutes?: number;
  readonly startHours?: number;
}

export const conversation = ({
  people,
  messages,
  gapMinutes = 2,
  startHours = 0,
}: ConversationOptions): ReadonlyArray<ShapeMessage> =>
  Array.map(Array.range(0, messages - 1), (index) => ({
    authorId: people[index % people.length] ?? "person",
    atMs: STARTED_AT + startHours * HOUR_MS + index * gapMinutes * MINUTE_MS,
    isReply: false,
    chars: CHAT_CHARS,
  }));

export interface NoticesOptions {
  readonly people: ReadonlyArray<string>;
  readonly messages: number;
  readonly gapHours?: number;
  readonly helpers?: ReadonlyArray<string>;
}

export const notices = ({
  people,
  messages,
  gapHours = 3,
  helpers = [],
}: NoticesOptions): ReadonlyArray<ShapeMessage> =>
  Array.flatMap(Array.range(0, messages - 1), (index) => {
    const atMs = STARTED_AT + index * gapHours * HOUR_MS;

    return [
      { authorId: people[index % people.length] ?? "person", atMs, isReply: false, chars: 90 },
      ...Array.map(helpers, (authorId, reply) => ({
        authorId,
        atMs: atMs + (reply + 1) * 9 * MINUTE_MS,
        isReply: true,
        chars: REPLY_CHARS,
      })),
    ];
  });

export const roster = (prefix: string, count: number) =>
  Array.map(Array.range(1, count), (index) => `${prefix}${index}`);
