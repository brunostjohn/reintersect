/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Option } from "effect";
import {
  kickoffReplyLabel,
  kickoffRequesterLabel,
  kickoffStartedWith,
  toExecuteKickoff,
} from "./executeKickoff";

jest.mock("@reintersect/effect/schema", () => {
  const { Schema } = require("effect");

  return {
    ExecuteSystemEventDataSchema: Schema.Struct({
      kind: Schema.Literal("execute"),
      postId: Schema.String,
      focusReplyId: Schema.optional(Schema.String),
      note: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
      call: Schema.optional(
        Schema.Struct({ callId: Schema.String, fromMs: Schema.Number, toMs: Schema.Number }),
      ),
      model: Schema.optional(Schema.Unknown),
    }),
  };
});

const executeEvent = (data: Record<string, unknown>) => ({
  kind: "execute",
  createdAt: 10,
  data: { kind: "execute", postId: "post-1", ...data },
});

it("reads the source of an execute kickoff", () => {
  expect(Option.getOrThrow(toExecuteKickoff(executeEvent({}))).source).toEqual({
    kind: "conversation",
  });
  expect(
    Option.getOrThrow(toExecuteKickoff(executeEvent({ focusReplyId: "reply-1" }))).source,
  ).toEqual({ kind: "reply", replyId: "reply-1" });
  expect(
    Option.getOrThrow(
      toExecuteKickoff(executeEvent({ call: { callId: "call-1", fromMs: 1000, toMs: 61_000 } })),
    ).source,
  ).toEqual({ kind: "call", callId: "call-1", fromMs: 1000, toMs: 61_000 });
});

it("ignores other system events", () => {
  expect(Option.isNone(toExecuteKickoff({ kind: "compaction", createdAt: 1, data: {} }))).toBe(
    true,
  );
  expect(Option.isNone(toExecuteKickoff(undefined))).toBe(true);
});

it("falls back to the first reply's model when the kickoff has none", () => {
  const kickoff = Option.getOrThrow(toExecuteKickoff(executeEvent({})));

  expect(
    kickoffStartedWith({
      kickoff,
      conversationType: "reintersect",
      firstReply: { modelProvider: "Anthropic", modelId: "claude-opus-5", reasoningEffort: null },
    }),
  ).toEqual({
    conversationType: "reintersect",
    modelProvider: "Anthropic",
    modelId: "claude-opus-5",
    reasoningEffort: null,
  });
  expect(kickoffStartedWith({ kickoff, conversationType: "codex", firstReply: null })).toBeNull();
});

it("names the requester and the reply from the viewer's side", () => {
  const requester = { id: "member-1", user: { firstName: "Ada", lastName: "Lovelace" } };

  expect(kickoffRequesterLabel({ requester, viewerId: "member-1" })).toBe("You");
  expect(kickoffRequesterLabel({ requester, viewerId: "member-2" })).toBe("Ada Lovelace");
  expect(kickoffRequesterLabel({ requester: null, viewerId: "member-2" })).toBe("A former member");
  expect(kickoffReplyLabel({ author: requester, requester, viewerId: "member-2" })).toBe(
    "their reply",
  );
  expect(kickoffReplyLabel({ author: requester, requester, viewerId: "member-1" })).toBe(
    "your reply",
  );
  expect(
    kickoffReplyLabel({
      author: { id: "member-3", user: { firstName: "Grace" } },
      requester,
      viewerId: "member-2",
    }),
  ).toBe("Grace's reply");
});
