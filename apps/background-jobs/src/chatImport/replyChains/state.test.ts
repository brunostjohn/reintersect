import type { ChainMessageDetail, ChainRow, ReplyChain } from "#chatImport/replyChains/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option } from "effect";
import {
  REPLY_CHAIN_STATE_HEAD_MESSAGES,
  REPLY_CHAIN_STATE_MESSAGE_MAX_CHARS,
  REPLY_CHAIN_STATE_TAIL_MESSAGES,
} from "#chatImport/replyChains/questions";
import { replyChainState, stateRowIds } from "#chatImport/replyChains/state";

const CHANNEL = {
  sourceChannelId: "C1",
  name: "help",
  kind: "text" as const,
  categoryName: "Support",
};

const row = (id: string, minute: number, replyTo: string | null): ChainRow => ({
  id: `row_${id}`,
  sourceMessageId: id,
  sourceThreadId: null,
  replyToSourceMessageId: replyTo,
  kind: "message",
  createdAt: new Date(Date.UTC(2026, 8, 1, 9, minute)),
  human: true,
  promoted: false,
  chainThreadId: null,
  checked: false,
});

const details = (entries: ReadonlyArray<readonly [string, ChainMessageDetail]>) =>
  HashMap.fromIterable(Array.map(entries, ([id, detail]) => [`row_${id}`, detail] as const));

describe("replyChainState", () => {
  it("names who replied to which message by position", () => {
    const members = [row("q", 0, null), row("a", 1, "q"), row("thanks", 2, "a")];
    const chain: ReplyChain = {
      root: members[0] ?? row("q", 0, null),
      members,
      threadStarter: Option.none(),
      chainThreadId: "q",
    };

    expect(
      replyChainState({
        channel: CHANNEL,
        chain,
        details: details([
          ["q", { author: "Ada", text: "How do I rotate the API key?", attachments: 0 }],
          ["a", { author: "Grace", text: "Settings, then Keys", attachments: 1 }],
          ["thanks", { author: "Ada", text: "  thanks  ", attachments: 0 }],
        ]),
      }),
    ).toEqual({
      channel: { name: "help", kind: "text channel", category: "Support" },
      messages: [
        { position: 1, author: "Ada", text: "How do I rotate the API key?", reply_to: null },
        {
          position: 2,
          author: "Grace",
          text: "Settings, then Keys [1 attachment]",
          reply_to: 1,
        },
        { position: 3, author: "Ada", text: "thanks", reply_to: 2 },
      ],
    });
  });

  it("includes the thread starter for a thread attachment", () => {
    const starter = { ...row("starter", 0, null), kind: "threadParent" as const };
    const attach = row("attach", 1, "starter");
    const state = replyChainState({
      channel: CHANNEL,
      chain: {
        root: attach,
        members: [attach],
        threadStarter: Option.some(starter),
        chainThreadId: "starter",
      },
      details: details([
        ["starter", { author: "Ada", text: "Release 2.0 checklist", attachments: 0 }],
        ["attach", { author: "Grace", text: "I can take the changelog", attachments: 0 }],
      ]),
    });

    expect(state).toEqual({
      channel: { name: "help", kind: "text channel", category: "Support" },
      messages: [
        {
          position: 1,
          author: "Grace",
          text: "I can take the changelog",
          reply_to: "thread_starter",
        },
      ],
      thread_starter: { author: "Ada", text: "Release 2.0 checklist" },
    });
  });

  it("keeps the first and last messages of a long chain and clips long text", () => {
    const length = REPLY_CHAIN_STATE_HEAD_MESSAGES + REPLY_CHAIN_STATE_TAIL_MESSAGES + 7;
    const members = Array.makeBy(length, (index) =>
      row(`m${index}`, index, index === 0 ? null : `m${index - 1}`),
    );
    const chain: ReplyChain = {
      root: members[0] ?? row("m0", 0, null),
      members,
      threadStarter: Option.none(),
      chainThreadId: "m0",
    };
    const state = replyChainState({
      channel: CHANNEL,
      chain,
      details: details([["m0", { author: "Ada", text: "x".repeat(2000), attachments: 0 }]]),
    });
    const positions = Array.map(state.messages, (message) =>
      "position" in message ? message.position : `skipped ${message.skipped_messages}`,
    );

    expect(positions).toEqual([
      ...Array.makeBy(REPLY_CHAIN_STATE_HEAD_MESSAGES, (index) => index + 1),
      "skipped 7",
      ...Array.makeBy(
        REPLY_CHAIN_STATE_TAIL_MESSAGES,
        (index) => length - REPLY_CHAIN_STATE_TAIL_MESSAGES + index + 1,
      ),
    ]);
    expect(
      Option.map(Array.head(state.messages), (message) =>
        "text" in message ? message.text.length : 0,
      ),
    ).toEqual(Option.some(REPLY_CHAIN_STATE_MESSAGE_MAX_CHARS));
    expect(stateRowIds(chain)).toHaveLength(
      REPLY_CHAIN_STATE_HEAD_MESSAGES + REPLY_CHAIN_STATE_TAIL_MESSAGES,
    );
  });
});
