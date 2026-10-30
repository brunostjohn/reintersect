import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { LabelEntry, RetrievalRequest } from "@reintersect/chat-structuring/simulate";
import type { BackfillPass } from "#evals/structuring/backfill/types";
import { describe, expect, it } from "@effect/vitest";
import { SMALLTALK } from "@reintersect/chat-structuring/contract";
import { corpusById } from "@reintersect/chat-structuring/corpus";
import { chatMessagesAt } from "@reintersect/chat-structuring/script";
import { circlesOf } from "@reintersect/chat-structuring/simulate";
import { Array, Option } from "effect";
import { STREAM_WINDOW } from "#circleChat/constants";
import { oldestFirst } from "#evals/structuring/backfill/batches";
import { backfillRequest } from "#evals/structuring/backfill/request";

const scriptOf = (id: string) => Option.getOrThrow(corpusById(id));

const historyOf = (script: ChatScript) =>
  Array.sort(chatMessagesAt(script, Number.POSITIVE_INFINITY), oldestFirst);

const ids = (messages: ReadonlyArray<ChatMessage>) => Array.map(messages, ({ id }) => id);

const range = (messages: ReadonlyArray<ChatMessage>, start: number, end: number) =>
  Array.take(Array.drop(messages, start), end - start);

const filed = (conversation: string): LabelEntry => ({
  conversation: Option.some(conversation),
  confidence: 0.9,
  provisional: false,
  pinned: false,
  overridable: false,
  arrivedAtMs: 0,
});

const labelled = (messages: ReadonlyArray<ChatMessage>, conversation: string) =>
  Array.map(messages, ({ id }) => [id, filed(conversation)] as const);

interface RequestOptions {
  readonly script: ChatScript;
  readonly labels: ReadonlyMap<string, LabelEntry>;
  readonly pass: BackfillPass;
  readonly start: number;
  readonly end: number;
  readonly streamWindow?: number;
  readonly dormant?: Array<ReadonlyArray<string>>;
}

const requestFor = ({
  script,
  labels,
  pass,
  start,
  end,
  streamWindow = STREAM_WINDOW,
  dormant = [],
}: RequestOptions) => {
  const history = historyOf(script);

  return backfillRequest({
    circle: Array.unsafeGet(circlesOf(script), 0),
    messages: history,
    labels,
    titles: new Map(),
    retrieve: (retrieval: RetrievalRequest) => {
      dormant.push(Array.map(retrieval.dormant, ({ id }) => id));

      return [];
    },
    streamWindow,
    pass,
    batchId: "batch",
    targets: Option.getOrThrow(
      Array.match(range(history, start, end), {
        onEmpty: () => Option.none(),
        onNonEmpty: Option.some,
      }),
    ),
  }).request;
};

describe("backfill request", () => {
  it("keeps the 40 newest lines up to the batch's last message, so a bigger batch sees less earlier chat", () => {
    const script = scriptOf("run-to-done");
    const history = historyOf(script);
    const labels = new Map(labelled(Array.take(history, 25), SMALLTALK));

    const ten = requestFor({ script, labels, pass: "place", start: 30, end: 40 });
    const twentyFive = requestFor({ script, labels, pass: "place", start: 25, end: 50 });

    expect(ids(ten.stream)).toEqual(ids(range(history, 0, 40)));
    expect(ids(twentyFive.stream)).toEqual(ids(range(history, 10, 50)));
    expect(ten.stream.length - ten.targets.length).toBe(30);
    expect(twentyFive.stream.length - twentyFive.targets.length).toBe(15);
    expect(ten.atMs).toBe(Date.parse(Array.unsafeGet(history, 39).createdAt));
    expect(ten.lookahead).toEqual([]);
  });

  it("gives a batch more earlier chat in a wider stream window, up to the history before it", () => {
    const script = scriptOf("run-to-done");
    const history = historyOf(script);
    const labels = new Map(labelled(Array.take(history, 25), SMALLTALK));

    const streamOf = (streamWindow: number) =>
      requestFor({ script, labels, pass: "place", start: 25, end: 50, streamWindow }).stream;

    expect(ids(streamOf(45))).toEqual(ids(range(history, 5, 50)));
    expect(ids(streamOf(55))).toEqual(ids(range(history, 0, 50)));
    expect(Array.map([40, 45, 55], (window) => streamOf(window).length - 25)).toEqual([15, 20, 25]);
  });

  it("labels filed lines around the targets, never the targets, and looks ahead 20 lines on a recheck", () => {
    const script = scriptOf("run-to-done");
    const history = historyOf(script);
    const labels = new Map([
      ...labelled(Array.take(history, 25), SMALLTALK),
      ...labelled(range(history, 30, 31), "later"),
    ]);

    const recheck = requestFor({ script, labels, pass: "recheck", start: 20, end: 30 });

    expect(ids(recheck.lookahead)).toEqual(ids(range(history, 30, 50)));
    expect(Array.fromIterable(recheck.labels.keys())).toEqual([
      ...ids(range(history, 0, 20)),
      ...ids(range(history, 30, 31)),
    ]);
    expect(Array.map(recheck.cards, ({ id }) => id)).toEqual(["later"]);
  });

  it("offers recent and labelled conversations as live cards dated no later than the batch, and leaves the rest to retrieval", () => {
    const script = scriptOf("stuck-agreed");
    const history = historyOf(script);
    const dormant: Array<ReadonlyArray<string>> = [];
    const labels = new Map([
      ...labelled(range(history, 0, 6), "old-topic"),
      ...labelled(range(history, 70, 76), "recent-topic"),
      ...labelled(range(history, 100, 104), "recent-topic"),
      ...labelled(range(history, 104, 109), "later-topic"),
    ]);
    const lastAt = Array.unsafeGet(history, 99).createdAt;

    const request = requestFor({ script, labels, pass: "place", start: 90, end: 100, dormant });
    const cards = new Map(Array.map(request.cards, (card) => [card.id, card] as const));

    expect(dormant).toEqual([["old-topic"]]);
    expect(Array.fromIterable(cards.keys()).sort()).toEqual(["later-topic", "recent-topic"]);
    expect(cards.get("recent-topic")).toMatchObject({
      candidateSource: "live",
      createdAt: Array.unsafeGet(history, 70).createdAt,
      lastActivityAt: lastAt,
    });
    expect(Array.map(cards.get("recent-topic")?.lastMessages ?? [], ({ id }) => id)).toEqual(
      ids(range(history, 101, 104)),
    );
    expect(cards.get("later-topic")).toMatchObject({ createdAt: lastAt, lastActivityAt: lastAt });
    expect(Array.fromIterable(request.labels.values())).toEqual(
      Array.makeBy(6, () => ({
        conversation: "recent-topic",
        confidence: 0.9,
        provisional: false,
      })),
    );
  });
});
