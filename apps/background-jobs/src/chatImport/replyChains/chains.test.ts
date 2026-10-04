import type { ChainRow, ReplyChain } from "#chatImport/replyChains/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { buildReplyChains } from "#chatImport/replyChains/chains";

interface RowOptions {
  readonly id: string;
  readonly minute: number;
  readonly replyTo?: string;
  readonly kind?: ChainRow["kind"];
  readonly human?: boolean;
  readonly promoted?: boolean;
  readonly chainThreadId?: string;
  readonly checked?: boolean;
  readonly sourceThreadId?: string;
}

const row = ({
  id,
  minute,
  replyTo,
  kind = "message",
  human = true,
  promoted = false,
  chainThreadId,
  checked = false,
  sourceThreadId,
}: RowOptions): ChainRow => ({
  id: `row_${id}`,
  sourceMessageId: id,
  sourceThreadId: sourceThreadId ?? null,
  replyToSourceMessageId: replyTo ?? null,
  kind,
  createdAt: new Date(Date.UTC(2026, 8, 1, 9, minute)),
  human,
  promoted,
  chainThreadId: chainThreadId ?? null,
  checked,
});

const shape = (chains: ReadonlyArray<ReplyChain>) =>
  Array.map(chains, (chain) => ({
    root: chain.root.sourceMessageId,
    members: Array.map(chain.members, ({ sourceMessageId }) => sourceMessageId),
    starter: Option.getOrNull(Option.map(chain.threadStarter, (starter) => starter.id)),
    chainThreadId: chain.chainThreadId,
  }));

describe("buildReplyChains", () => {
  it("splits interleaved replies into one chain per root, ordered by time", () => {
    const chains = buildReplyChains([
      row({ id: "b2", minute: 5, replyTo: "b1" }),
      row({ id: "a1", minute: 0 }),
      row({ id: "b1", minute: 1 }),
      row({ id: "a2", minute: 2, replyTo: "a1" }),
      row({ id: "a3", minute: 3, replyTo: "a2" }),
      row({ id: "a4", minute: 4, replyTo: "a1" }),
      row({ id: "lone", minute: 6 }),
    ]);

    expect(shape(chains)).toEqual([
      { root: "a1", members: ["a1", "a2", "a3", "a4"], starter: null, chainThreadId: "a1" },
      { root: "b1", members: ["b1", "b2"], starter: null, chainThreadId: "b1" },
    ]);
  });

  it("starts a chain at a reply whose target is missing or is not a human message", () => {
    const chains = buildReplyChains([
      row({ id: "bot", minute: 0, human: false }),
      row({ id: "onBot", minute: 1, replyTo: "bot" }),
      row({ id: "onBotReply", minute: 2, replyTo: "onBot" }),
      row({ id: "gone1", minute: 3, replyTo: "deleted" }),
      row({ id: "gone2", minute: 4, replyTo: "gone1" }),
      row({ id: "threadMsg", minute: 5, kind: "threadReply", sourceThreadId: "T1" }),
      row({ id: "onThreadMsg", minute: 6, replyTo: "threadMsg" }),
      row({ id: "onThreadMsgReply", minute: 7, replyTo: "onThreadMsg" }),
    ]);

    expect(Array.map(shape(chains), ({ root, members }) => [root, members])).toEqual([
      ["onBot", ["onBot", "onBotReply"]],
      ["gone1", ["gone1", "gone2"]],
      ["onThreadMsg", ["onThreadMsg", "onThreadMsgReply"]],
    ]);
  });

  it("leaves bot replies out of a chain and needs one human reply to make a candidate", () => {
    const chains = buildReplyChains([
      row({ id: "q", minute: 0 }),
      row({ id: "botAnswer", minute: 1, replyTo: "q", human: false }),
      row({ id: "afterBot", minute: 2, replyTo: "botAnswer" }),
    ]);

    expect(chains).toEqual([]);
  });

  it("attaches a single inline reply to a thread starter as that thread's chain", () => {
    const chains = buildReplyChains([
      row({ id: "starter", minute: 0, kind: "threadParent", sourceThreadId: "T_DEPLOY" }),
      row({ id: "onStarter", minute: 1, replyTo: "starter" }),
      row({ id: "botStarter", minute: 2, kind: "threadParent", human: false }),
      row({ id: "onBotStarter", minute: 3, replyTo: "botStarter" }),
      row({ id: "done", minute: 4, kind: "threadParent", promoted: true }),
      row({ id: "onDone", minute: 5, replyTo: "done" }),
      row({ id: "onDoneReply", minute: 6, replyTo: "onDone" }),
    ]);

    expect(shape(chains)).toEqual([
      {
        root: "onStarter",
        members: ["onStarter"],
        starter: "row_starter",
        chainThreadId: "T_DEPLOY",
      },
      {
        root: "onDone",
        members: ["onDone", "onDoneReply"],
        starter: null,
        chainThreadId: "onDone",
      },
    ]);
  });

  it("keeps a thread attachment's further replies in its chain", () => {
    const chains = buildReplyChains([
      row({ id: "starter", minute: 0, kind: "threadParent" }),
      row({ id: "attach", minute: 1, replyTo: "starter" }),
      row({ id: "attachReply", minute: 2, replyTo: "attach" }),
    ]);

    expect(shape(chains)).toEqual([
      {
        root: "attach",
        members: ["attach", "attachReply"],
        starter: "row_starter",
        chainThreadId: "starter",
      },
    ]);
  });

  it("skips chains that were already decided, promoted or claimed", () => {
    const chains = buildReplyChains([
      row({ id: "checked", minute: 0, checked: true }),
      row({ id: "checkedReply", minute: 1, replyTo: "checked" }),
      row({ id: "claimed", minute: 2, chainThreadId: "claimed" }),
      row({ id: "claimedReply", minute: 3, replyTo: "claimed", chainThreadId: "claimed" }),
      row({ id: "promoted", minute: 4 }),
      row({ id: "promotedReply", minute: 5, replyTo: "promoted", promoted: true }),
      row({ id: "open", minute: 6 }),
      row({ id: "openReply", minute: 7, replyTo: "open" }),
    ]);

    expect(Array.map(shape(chains), ({ root }) => root)).toEqual(["open"]);
  });

  it("keeps a chain where one author replies to themselves", () => {
    const chains = buildReplyChains([
      row({ id: "note", minute: 0 }),
      row({ id: "selfReply", minute: 1, replyTo: "note" }),
    ]);

    expect(Array.map(shape(chains), ({ members }) => members)).toEqual([["note", "selfReply"]]);
  });

  it("ignores reply targets that point forward in time", () => {
    const chains = buildReplyChains([
      row({ id: "early", minute: 0, replyTo: "late" }),
      row({ id: "late", minute: 1, replyTo: "early" }),
    ]);

    expect(shape(chains)).toEqual([
      { root: "early", members: ["early", "late"], starter: null, chainThreadId: "early" },
    ]);
  });

  it("builds a very deep chain without recursion", () => {
    const depth = 5000;
    const chains = buildReplyChains(
      Array.makeBy(depth, (index) =>
        row({
          id: `m${index}`,
          minute: index,
          ...(index === 0 ? {} : { replyTo: `m${index - 1}` }),
        }),
      ),
    );

    expect(Array.map(chains, ({ members }) => members.length)).toEqual([depth]);
  });
});
