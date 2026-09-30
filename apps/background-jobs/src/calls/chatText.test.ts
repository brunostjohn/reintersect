import { describe, expect, it } from "@effect/vitest";
import { Effect, Logger } from "effect";
import { readableCallChat } from "./chatText";
import {
  BROKEN_CHAT_BODY,
  EMPTY_CHAT_BODY,
  MENTION_LINK_CHAT_BODY,
  MENTION_LINK_CHAT_TEXT,
} from "./chatTextFixtures";

const createdAt = new Date("2026-09-22T10:01:05.000Z");

describe("readableCallChat", () => {
  it.effect(
    "turns stored chat documents into readable markdown and keeps the rest of the row",
    () =>
      Effect.gen(function* () {
        const chat = yield* readableCallChat([
          { id: "chat-1", participantId: "guest", createdAt, body: MENTION_LINK_CHAT_BODY },
          { id: "chat-2", participantId: "guest", createdAt, body: EMPTY_CHAT_BODY },
        ]);

        expect(chat).toEqual([
          { id: "chat-1", participantId: "guest", createdAt, text: MENTION_LINK_CHAT_TEXT },
          { id: "chat-2", participantId: "guest", createdAt, text: "" },
        ]);
        expect(chat.map(({ text }) => text).join("\n")).not.toContain('"type":"doc"');
      }),
  );

  it.effect("skips a message it cannot read and logs its id and error tag, never its body", () => {
    const logs: unknown[] = [];
    const collect = Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    });

    return Effect.gen(function* () {
      const chat = yield* readableCallChat([
        { id: "chat-bad", participantId: "guest", createdAt, body: BROKEN_CHAT_BODY },
        { id: "chat-1", participantId: "guest", createdAt, body: MENTION_LINK_CHAT_BODY },
      ]);

      expect(chat.map(({ id }) => id)).toEqual(["chat-1"]);
      expect(logs).toEqual([
        {
          level: "WARN",
          message: [
            "Skipped an unreadable call chat message",
            { messageId: "chat-bad", errorTag: "ParseError" },
          ],
        },
      ]);
      expect(JSON.stringify(logs)).not.toContain(BROKEN_CHAT_BODY);
    }).pipe(Effect.provide(Logger.replace(Logger.defaultLogger, collect)));
  });
});
