import type { RecapTranscript } from "@reintersect/recap-svelte";
import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
import { Array, Option, Order, Schema } from "effect";
import { setContext } from "svelte";
import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";

export type RecapStoryListState = "ready" | "loading" | "error";

export const RECAP_STORY_CALL_ID = "call-story";

export const RECAP_STORY_TEAM_ID = "team-story";

export const RECAP_STORY_POST_ID = "post-story";

export type RecapStoryQueryListener = (queryName: string | undefined, args: unknown) => void;

type RecapStoryViews = Readonly<Record<string, (args: unknown) => StoryZeroView>>;

interface RecapStoryZeroOptions {
  readonly transcript: RecapTranscript | undefined;
  readonly state: RecapStoryListState;
  readonly onQuery?: RecapStoryQueryListener;
  readonly views?: RecapStoryViews;
}

const PageArgs = Schema.Struct({
  dir: Schema.Literal("forward", "backward"),
  limit: Schema.Number,
  start: Schema.NullOr(Schema.Struct({ id: Schema.String })),
  inclusive: Schema.optional(Schema.Boolean),
});

const SegmentArgs = Schema.Struct({ seq: Schema.Number });

const CitedArgs = Schema.Struct({ seqs: Schema.Array(Schema.Number) });

const MessageArgs = Schema.Struct({ messageId: Schema.String });

const decodePage = Schema.decodeUnknownOption(PageArgs);

const decodeSegment = Schema.decodeUnknownOption(SegmentArgs);

const decodeCited = Schema.decodeUnknownOption(CitedArgs);

const decodeMessage = Schema.decodeUnknownOption(MessageArgs);

const complete = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const pageOf = <Row extends { readonly id: string }>(
  rows: readonly Row[],
  { dir, limit, start, inclusive = false }: typeof PageArgs.Type,
) => {
  const at = start === null ? -1 : rows.findIndex(({ id }) => id === start.id);

  if (dir === "forward") {
    const from = start === null ? 0 : at + (inclusive ? 0 : 1);

    return rows.slice(from, from + limit);
  }

  const to = start === null ? rows.length : at + (inclusive ? 1 : 0);

  return Array.reverse(rows.slice(Math.max(0, to - limit), to));
};

interface SpokenAt {
  readonly startMs: number;
  readonly seq: number;
}

const spokenOrder = Order.combine(
  Order.mapInput(Order.number, ({ startMs }: SpokenAt) => startMs),
  Order.mapInput(Order.number, ({ seq }: SpokenAt) => seq),
);

const segmentRows = ({ segments }: RecapTranscript) =>
  Array.map(Array.sort(segments, spokenOrder), (segment) => ({
    ...segment,
    callId: RECAP_STORY_CALL_ID,
    transcriptVersion: 0,
    listenSessionId: "listen-story",
    trackSid: "TR_story",
    confidence: null,
    wordCount: segment.text.split(" ").length,
  }));

const chatRows = ({ chat }: RecapTranscript) =>
  Array.map(chat, (message) => ({
    id: message.id,
    callId: RECAP_STORY_CALL_ID,
    participantId: message.participantId,
    body: JSON.stringify(message.body),
    createdAt: message.createdAt,
    reactions: Array.flatMap(message.reactions, ({ emoji, count }) =>
      Array.makeBy(count, (index) => ({
        id: `${message.id}:${emoji}:${index}`,
        callId: RECAP_STORY_CALL_ID,
        messageId: message.id,
        participantId: `reactor-${index}`,
        emoji,
        createdAt: message.createdAt,
      })),
    ),
  }));

interface ListViewOptions<Row extends { readonly id: string }> {
  readonly state: RecapStoryListState;
  readonly rows: readonly Row[];
  readonly args: unknown;
}

const listView = <Row extends { readonly id: string }>({
  state,
  rows,
  args,
}: ListViewOptions<Row>): StoryZeroView => {
  if (state === "loading") return { current: [], details: UNKNOWN };
  if (state === "error") return { current: [], details: ERRORED };

  return complete(
    Option.match(decodePage(args), { onNone: () => rows, onSome: (page) => pageOf(rows, page) }),
  );
};

interface StoryRows {
  readonly segments: ReturnType<typeof segmentRows>;
  readonly chat: ReturnType<typeof chatRows>;
}

interface StoryQuery extends StoryRows {
  readonly state: RecapStoryListState;
  readonly args: unknown;
}

const STORY_VIEWS: Record<string, (query: StoryQuery) => StoryZeroView> = {
  "callRecap.transcriptSegments": ({ state, segments, args }) =>
    listView({ state, rows: segments, args }),
  "callRecap.chatMessages": ({ state, chat, args }) => listView({ state, rows: chat, args }),
  "callRecap.transcriptSegment": ({ segments, args }) => {
    const seq = Option.map(decodeSegment(args), (value) => value.seq);

    return complete(segments.find((segment) => Option.contains(seq, segment.seq)));
  },
  "callRecap.citedSegments": ({ segments, args }) =>
    complete(
      Option.match(decodeCited(args), {
        onNone: () => [],
        onSome: ({ seqs }) => Array.filter(segments, (segment) => seqs.includes(segment.seq)),
      }),
    ),
  "callRecap.chatMessage": ({ chat, args }) => {
    const id = Option.map(decodeMessage(args), (value) => value.messageId);

    return complete(chat.find((message) => Option.contains(id, message.id)));
  },
};

export const provideRecapStoryZero = (options: () => RecapStoryZeroOptions) => {
  const rows = $derived.by(() => {
    const { transcript } = options();

    return {
      segments: transcript === undefined ? [] : segmentRows(transcript),
      chat: transcript === undefined ? [] : chatRows(transcript),
    };
  });

  setQueryClientContext(new QueryClient());
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero(
    (queryName, args) => {
      const extra = options().views?.[queryName ?? ""];
      const view = STORY_VIEWS[queryName ?? ""];

      options().onQuery?.(queryName, args);

      if (extra !== undefined) return extra(args);

      return view === undefined
        ? complete(undefined)
        : view({ ...rows, state: options().state, args });
    },
    () => Promise.resolve(),
  );
};
