import type { FoldRow } from "#chatImport/foldPlan";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { planFold } from "#chatImport/foldPlan";

const AUTHOR = {
  id: "person-guest",
  displayName: "Kai",
  avatarUrl: null,
  matchedMemberId: null,
  actorId: null,
  isBot: false,
};

interface RowOptions {
  readonly id: string;
  readonly minute: number;
  readonly kind: FoldRow["kind"];
  readonly sourceThreadId: string | null;
  readonly replyTo?: string;
}

const row = ({ id, minute, kind, sourceThreadId, replyTo }: RowOptions): FoldRow => ({
  id,
  sourceMessageId: `S_${id}`,
  sourceThreadId,
  replyToSourceMessageId: replyTo === undefined ? null : `S_${replyTo}`,
  kind,
  createdAt: new Date(Date.UTC(2026, 2, 2, 9, minute)),
  author: AUTHOR,
});

const parentsOf = (rows: ReadonlyArray<FoldRow>) =>
  Option.map(planFold(rows), ({ entries }) =>
    Array.map(entries, ({ row: entry, parentSourceMessageId }) => [
      entry.id,
      Option.getOrNull(parentSourceMessageId),
    ]),
  );

describe("planFold", () => {
  it("nests a reply under a parent whose starter is not the thread id", () => {
    expect(
      parentsOf([
        row({ id: "kickoff", minute: 0, kind: "message", sourceThreadId: null }),
        row({ id: "starter", minute: 1, kind: "threadParent", sourceThreadId: "T_THREAD" }),
        row({ id: "reply", minute: 2, kind: "threadReply", sourceThreadId: "T_THREAD" }),
      ]),
    ).toEqual(
      Option.some([
        ["starter", null],
        ["reply", "S_starter"],
      ]),
    );
  });

  it("nests a reply under a parent that is its own thread", () => {
    expect(
      parentsOf([
        row({ id: "kickoff", minute: 0, kind: "message", sourceThreadId: null }),
        row({ id: "parent", minute: 1, kind: "threadParent", sourceThreadId: "S_parent" }),
        row({ id: "reply", minute: 2, kind: "threadReply", sourceThreadId: "S_parent" }),
        row({ id: "stray", minute: 3, kind: "threadReply", sourceThreadId: "S_missing" }),
      ]),
    ).toEqual(
      Option.some([
        ["parent", null],
        ["reply", "S_parent"],
        ["stray", null],
      ]),
    );
  });

  it("nests inline replies one level under their top-level target", () => {
    expect(
      parentsOf([
        row({ id: "kickoff", minute: 0, kind: "message", sourceThreadId: null }),
        row({ id: "answer", minute: 1, kind: "message", sourceThreadId: null, replyTo: "kickoff" }),
        row({ id: "question", minute: 2, kind: "message", sourceThreadId: null }),
        row({ id: "reply", minute: 3, kind: "message", sourceThreadId: null, replyTo: "question" }),
        row({ id: "deeper", minute: 4, kind: "message", sourceThreadId: null, replyTo: "reply" }),
        row({ id: "orphan", minute: 5, kind: "message", sourceThreadId: null, replyTo: "gone" }),
      ]),
    ).toEqual(
      Option.some([
        ["answer", null],
        ["question", null],
        ["reply", "S_question"],
        ["deeper", "S_question"],
        ["orphan", null],
      ]),
    );
  });

  it("flattens an inline reply to a thread reply under the thread's parent", () => {
    expect(
      parentsOf([
        row({ id: "kickoff", minute: 0, kind: "message", sourceThreadId: null }),
        row({ id: "starter", minute: 1, kind: "threadParent", sourceThreadId: "T_THREAD" }),
        row({ id: "inThread", minute: 2, kind: "threadReply", sourceThreadId: "T_THREAD" }),
        row({
          id: "onStarter",
          minute: 3,
          kind: "message",
          sourceThreadId: null,
          replyTo: "starter",
        }),
        row({
          id: "onThreadReply",
          minute: 4,
          kind: "message",
          sourceThreadId: null,
          replyTo: "inThread",
        }),
      ]),
    ).toEqual(
      Option.some([
        ["starter", null],
        ["inThread", "S_starter"],
        ["onStarter", "S_starter"],
        ["onThreadReply", "S_starter"],
      ]),
    );
  });

  it("keeps thread replies flat even when they carry a reply target", () => {
    expect(
      parentsOf([
        row({ id: "kickoff", minute: 0, kind: "message", sourceThreadId: null }),
        row({ id: "starter", minute: 1, kind: "threadParent", sourceThreadId: "T_THREAD" }),
        row({ id: "first", minute: 2, kind: "threadReply", sourceThreadId: "T_THREAD" }),
        row({
          id: "second",
          minute: 3,
          kind: "threadReply",
          sourceThreadId: "T_THREAD",
          replyTo: "first",
        }),
      ]),
    ).toEqual(
      Option.some([
        ["starter", null],
        ["first", "S_starter"],
        ["second", "S_starter"],
      ]),
    );
  });
});
