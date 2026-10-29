import type { StoryOp, StoryOpKind } from "#stories/write/contract";
import type { StoryBlockView, StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, Equal, HashSet, Match, Option, String } from "effect";
import { provenanceKey } from "#stories/write/blockList";
import { historyLead, historyPeriodLabel, historyPeriodOf } from "#stories/write/historyLead";
import { storyOpCites } from "#stories/write/ops";
import { alreadyTold } from "#stories/write/scope";
import { STORY_CHART_KIND } from "#stories/write/types";

const NOT_WORD = /[^\p{L}\p{N}]+/gu;

const normalized = (text: string) => String.trim(text.toLowerCase().replace(NOT_WORD, " "));

const withoutHistoryLead = (text: string) =>
  Option.match(historyPeriodOf(text), {
    onNone: () => text,
    onSome: (period) => text.slice(historyLead(historyPeriodLabel(period)).length),
  });

const joined = (sentences: ReadonlyArray<{ readonly text: string }>) =>
  Array.join(
    Array.map(sentences, ({ text }) => text),
    " ",
  );

const textsOf = (ctx: StoryPassContext, matches: (block: StoryBlockView) => boolean) =>
  HashSet.fromIterable(
    Array.filter(
      Array.map(Array.filter(ctx.blocks, matches), ({ sentences }) =>
        normalized(withoutHistoryLead(joined(sentences))),
      ),
      String.isNonEmpty,
    ),
  );

const presentIn = (texts: HashSet.HashSet<string>, text: string) =>
  String.isNonEmpty(normalized(text)) && HashSet.has(texts, normalized(text));

export const duplicateInserts = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) => {
  const history = textsOf(ctx, ({ region }) => region === "history");
  const body = textsOf(ctx, ({ region, kind }) => region === "body" && kind !== STORY_CHART_KIND);
  const charts = textsOf(ctx, ({ kind }) => kind === STORY_CHART_KIND);
  const repeats = (op: StoryOp) =>
    Match.value(op).pipe(
      Match.discriminators("kind")({
        AddHistory: ({ sentences }) => presentIn(history, joined(sentences)),
        InsertSection: ({ paragraphs }) =>
          Array.isNonEmptyReadonlyArray(paragraphs) &&
          Array.every(paragraphs, ({ sentences }) => presentIn(body, joined(sentences))),
        InsertChart: ({ title }) => presentIn(charts, title.text),
      }),
      Match.orElse(() => false),
    );

  return HashSet.fromIterable(
    Array.filterMap(ops, ({ index, op }) => Option.liftPredicate(index, () => repeats(op))),
  );
};

const NEW_BLOCK_KINDS: ReadonlyArray<StoryOpKind> = [
  "AddGatedNowSentence",
  "AddHistory",
  "InsertSection",
  "InsertChart",
  "InsertMessageRun",
];

export const citedSources = (ctx: StoryPassContext, keys: ReadonlyArray<string>) =>
  HashSet.fromIterable(
    Array.filterMap(keys, (key) =>
      Option.map(Option.fromNullable(ctx.evidence.get(key)), ({ provenance }) =>
        provenanceKey(provenance),
      ),
    ),
  );

export const retoldInserts = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) => {
  const told = Array.filter(
    Array.map(
      Array.filter(ctx.blocks, (block) => alreadyTold(ctx.pass, block)),
      ({ sentences }) =>
        citedSources(
          ctx,
          Array.flatMap(sentences, ({ cites }) => cites),
        ),
    ),
    (sources) => HashSet.size(sources) > 0,
  );
  const retold = (op: StoryOp) => {
    const sources = citedSources(ctx, storyOpCites(op));

    return (
      Array.contains(NEW_BLOCK_KINDS, op.kind) &&
      HashSet.size(sources) > 0 &&
      Array.some(told, (existing) => Equal.equals(existing, sources))
    );
  };

  return HashSet.fromIterable(
    Array.filterMap(ops, ({ index, op }) => Option.liftPredicate(index, () => retold(op))),
  );
};
