import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { OpenExternalWait } from "#circleChat/cards/externalWaits";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  externalWaitHandles,
  needsRelayCheck,
  relayedWaits,
  relayProblems,
} from "#circleChat/cards/externalRelay";

const WAITS: ReadonlyArray<OpenExternalWait> = [
  {
    id: "wait_1",
    personId: "person_sam",
    name: "Sam Lee",
    why: "Send the security questionnaire",
    sinceMs: Date.parse("2026-10-22T09:00:00.000Z"),
  },
  {
    id: "wait_2",
    personId: "person_dana",
    name: "Dana Okafor",
    why: "Share the pilot budget",
    sinceMs: Date.parse("2026-10-22T09:30:00.000Z"),
  },
];

const message = (id: string, createdAt: string): ChatMessage => ({
  id,
  authorId: "mem_bruno",
  authorKind: "member",
  createdAt,
  text: "Sam sent the questionnaire over",
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
});

const MESSAGES = [
  message("msg_before", "2026-10-22T08:00:00.000Z"),
  message("msg_after", "2026-10-22T10:00:00.000Z"),
];

describe("externalWaitHandles", () => {
  it("gives each open wait an x handle in order", () => {
    expect(externalWaitHandles(WAITS).map(({ handle, name }) => [handle, name])).toStrictEqual([
      ["x1", "Sam Lee"],
      ["x2", "Dana Okafor"],
    ]);
  });
});

describe("needsRelayCheck", () => {
  it("asks the status model only for a message after the oldest wait it hasn't heard", () => {
    expect(
      needsRelayCheck({ messages: MESSAGES, heardThroughMs: Option.none(), waits: WAITS }),
    ).toBe(true);
    expect(
      needsRelayCheck({
        messages: MESSAGES,
        heardThroughMs: Option.some(Date.parse("2026-10-22T10:00:00.000Z")),
        waits: WAITS,
      }),
    ).toBe(false);
    expect(needsRelayCheck({ messages: MESSAGES, heardThroughMs: Option.none(), waits: [] })).toBe(
      false,
    );
  });
});

describe("relayedWaits", () => {
  it("keeps relays of listed waits by messages in the conversation, once per wait", () => {
    expect(
      relayedWaits({
        output: Option.some({
          relayed: [
            { wait: "x1", messageId: "msg_after" },
            { wait: "x1", messageId: "msg_before" },
            { wait: "x3", messageId: "msg_after" },
            { wait: "x2", messageId: "msg_missing" },
          ],
        }),
        waits: WAITS,
        messages: MESSAGES,
      }).map(({ wait, messageId }) => [wait.id, messageId]),
    ).toStrictEqual([["wait_1", "msg_after"]]);
  });
});

describe("relayProblems", () => {
  it("asks for a repair when a relay names an unknown wait or message", () => {
    const problems = relayProblems({ waits: externalWaitHandles(WAITS), messages: MESSAGES });

    expect(problems({ relayed: [{ wait: "x1", messageId: "msg_after" }] })).toStrictEqual([]);
    expect(problems({ relayed: [{ wait: "x9", messageId: "msg_missing" }] })).toHaveLength(2);
  });
});
