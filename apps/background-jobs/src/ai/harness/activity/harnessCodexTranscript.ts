import type {
  CodexChildState,
  CodexLiveItem,
  CodexLiveTurn,
  CodexStreamKind,
  SubagentPart,
} from "./types";
import { isMainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { Array, HashSet, Match, Option, Schema, String } from "effect";
import { CodexThreadItem } from "./harnessCodexItemSchema";
import { codexItemParts, isMainAgentItem } from "./harnessCodexItems";
import { withoutNul } from "./harnessSubagentParts";

const STEP_START: SubagentPart = { type: "step-start" };

const TurnStarted = Schema.Struct({ turn: Schema.Struct({ id: Schema.String }) });

const ItemEvent = Schema.Struct({ turnId: Schema.String, item: Schema.Unknown });

const TextDelta = Schema.Struct({
  turnId: Schema.String,
  itemId: Schema.String,
  delta: Schema.String,
});

const ReasoningDelta = Schema.Struct({ ...TextDelta.fields, summaryIndex: Schema.Number });

const SnapshotTurn = Schema.Struct({ id: Schema.String, items: Schema.Array(Schema.Unknown) });

const ReplyText = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

interface ItemChange {
  readonly turnId: string;
  readonly itemId: string;
  readonly change: (item: Option.Option<CodexLiveItem>) => CodexLiveItem;
}

interface CodexAdvance {
  readonly codex: CodexChildState;
  readonly changed: boolean;
}

interface StreamedDelta {
  readonly turnId: string;
  readonly itemId: string;
  readonly kind: CodexStreamKind;
  readonly index: number;
  readonly delta: string;
}

interface CodexChildEventInput {
  readonly method: string;
  readonly params: unknown;
}

export const newCodexChild = (notifies: boolean): CodexChildState => ({
  active: false,
  notifies,
  snapshotted: false,
  prefix: [],
  turns: [],
});

const liveItemOf = (item: CodexThreadItem, settled: boolean): CodexLiveItem => ({
  id: item.id,
  fromMainAgent: isMainAgentItem(item),
  parts: withoutNul(codexItemParts(item, settled)),
  streamed: [],
  settled,
});

interface TurnChange {
  readonly turnId: string;
  readonly change: (turn: CodexLiveTurn) => CodexLiveTurn;
}

const withTurn = (turns: ReadonlyArray<CodexLiveTurn>, { turnId, change }: TurnChange) =>
  Option.match(
    Array.findFirstIndex(turns, ({ id }) => id === turnId),
    {
      onNone: () => Array.append(turns, change({ id: turnId, items: [] })),
      onSome: (index) => Array.modify(turns, index, change),
    },
  );

const upsertItem = (items: ReadonlyArray<CodexLiveItem>, item: CodexLiveItem) =>
  Option.match(
    Array.findFirstIndex(items, ({ id }) => id === item.id),
    {
      onNone: () => Array.append(items, item),
      onSome: (index) => Array.replace(items, index, item),
    },
  );

const changeItem = (
  codex: CodexChildState,
  { turnId, itemId, change }: ItemChange,
): CodexAdvance => {
  const found = Option.flatMap(
    Array.findFirst(codex.turns, ({ id }) => id === turnId),
    ({ items }) => Array.findFirst(items, ({ id }) => id === itemId),
  );
  const item = change(found);
  const before = Option.match(found, { onNone: () => [], onSome: ({ parts }) => parts });

  return {
    codex: {
      ...codex,
      turns: withTurn(codex.turns, {
        turnId,
        change: (turn) => ({ ...turn, items: upsertItem(turn.items, item) }),
      }),
    },
    changed: JSON.stringify(item.parts) !== JSON.stringify(before),
  };
};

const streamItem = (codex: CodexChildState, { kind, index, delta, ...at }: StreamedDelta) =>
  changeItem(codex, {
    ...at,
    change: (found) => {
      const item = Option.getOrElse(
        found,
        (): CodexLiveItem => ({
          id: at.itemId,
          fromMainAgent: false,
          parts: [],
          streamed: [],
          settled: false,
        }),
      );

      if (item.settled) return item;

      const streamed = Array.makeBy(Math.max(item.streamed.length, index + 1), (position) =>
        position === index
          ? `${item.streamed[position] ?? ""}${delta}`
          : (item.streamed[position] ?? ""),
      );
      const text = Array.filter(streamed, String.isNonEmpty).join("\n\n");
      const part: SubagentPart =
        kind === "text"
          ? { type: "text", text, state: "streaming" }
          : { type: "reasoning", text, state: "streaming" };

      return { ...item, streamed, parts: withoutNul([part]) };
    },
  });

const turnParts = (turn: CodexLiveTurn) =>
  Array.reduce(
    turn.items,
    { open: false, parts: Array.empty<SubagentPart>() },
    ({ open, parts }, item) => {
      if (item.fromMainAgent) return { open: false, parts: [...parts, ...item.parts] };
      if (item.parts.length === 0) return { open, parts };

      return { open: true, parts: [...parts, ...(open ? [] : [STEP_START]), ...item.parts] };
    },
  ).parts;

export const codexChildParts = (codex: CodexChildState) => [
  ...codex.prefix,
  ...Array.flatMap(codex.turns, turnParts),
];

const decodedItem = (params: unknown) =>
  Option.flatMap(Schema.decodeUnknownOption(ItemEvent)(params), ({ turnId, item }) =>
    Option.map(Schema.decodeUnknownOption(CodexThreadItem)(item), (decoded) => ({
      turnId,
      item: decoded,
    })),
  );

interface NoteItemOptions {
  readonly params: unknown;
  readonly settled: boolean;
}

const noteItem = (codex: CodexChildState, { params, settled }: NoteItemOptions) =>
  Option.map(decodedItem(params), ({ turnId, item }) =>
    changeItem(codex, {
      turnId,
      itemId: item.id,
      change: (found) =>
        settled || Option.isNone(found) ? liveItemOf(item, settled) : found.value,
    }),
  );

export const advanceCodexChild = (
  codex: CodexChildState,
  { method, params }: CodexChildEventInput,
) =>
  Match.value(method).pipe(
    Match.withReturnType<Option.Option<CodexAdvance>>(),
    Match.when("turn/started", () =>
      Option.map(Schema.decodeUnknownOption(TurnStarted)(params), ({ turn }) => ({
        codex: {
          ...codex,
          turns: withTurn(codex.turns, { turnId: turn.id, change: (started) => started }),
        },
        changed: false,
      })),
    ),
    Match.when("item/started", () => noteItem(codex, { params, settled: false })),
    Match.when("item/completed", () => noteItem(codex, { params, settled: true })),
    Match.when("item/agentMessage/delta", () =>
      Option.map(Schema.decodeUnknownOption(TextDelta)(params), (delta) =>
        streamItem(codex, { ...delta, kind: "text", index: 0 }),
      ),
    ),
    Match.when("item/reasoning/summaryTextDelta", () =>
      Option.map(Schema.decodeUnknownOption(ReasoningDelta)(params), ({ summaryIndex, ...delta }) =>
        streamItem(codex, { ...delta, kind: "reasoning", index: summaryIndex }),
      ),
    ),
    Match.orElse(() => Option.none()),
  );

export const applyCodexSnapshot = (
  codex: CodexChildState,
  turns: ReadonlyArray<unknown>,
): CodexChildState => {
  const snapshot = Array.filterMap(turns, (turn) =>
    Option.map(Schema.decodeUnknownOption(SnapshotTurn)(turn), ({ id, items }) => ({
      id,
      items: Array.filterMap(items, (item) =>
        Option.map(Schema.decodeUnknownOption(CodexThreadItem)(item), (decoded) =>
          liveItemOf(decoded, true),
        ),
      ),
    })),
  );
  const covered = HashSet.fromIterable(Array.map(snapshot, ({ id }) => id));

  return {
    ...codex,
    snapshotted: true,
    prefix: Array.flatMap(snapshot, turnParts),
    turns: Array.filter(codex.turns, ({ id }) => !HashSet.has(covered, id)),
  };
};

export const withStoredCodexParts = (
  codex: CodexChildState,
  stored: ReadonlyArray<SubagentPart>,
): CodexChildState => (codex.snapshotted ? codex : { ...codex, prefix: stored });

const replyTextOf = (part: SubagentPart) =>
  isMainAgentMessagePart(part)
    ? Option.none<string>()
    : Option.map(Schema.decodeUnknownOption(ReplyText)(part), ({ text }) => text);

export const lastCodexReply = (codex: CodexChildState) =>
  Option.flatMap(Array.last(codex.turns), (turn) =>
    Array.last(Array.filterMap(turnParts(turn), replyTextOf)),
  );
