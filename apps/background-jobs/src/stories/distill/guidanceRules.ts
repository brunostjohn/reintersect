import type { StoryGuidanceKind } from "@reintersect/effect/schema";
import type { StoryGuidanceDistill, StoryGuidanceRetireReason } from "./schema.ts";
import type {
  DistillLine,
  DistillSteer,
  GuidanceAdd,
  GuidanceMemoryFact,
  GuidancePlan,
  GuidanceRetire,
  GuidanceUpdate,
} from "./types.ts";
import {
  STORY_GUIDANCE_MAX_CHARS,
  STORY_GUIDANCE_MAX_LINES,
  STORY_GUIDANCE_TEXT_MAX_LENGTH,
} from "@reintersect/zero/mutations";
import {
  Array,
  DateTime,
  HashMap,
  HashSet,
  Match,
  Number,
  Option,
  Order,
  pipe,
  String,
} from "effect";
import { storyWordCount } from "#stories/write/simulate";
import { quoted } from "#stories/write/validate/problem";
import { scrubDashes } from "#voice/scrub";
import { STORY_MEMORY_FACT_MAX_WORDS } from "./contract.ts";

export interface GuidanceRulesOptions {
  readonly lines: ReadonlyArray<DistillLine>;
  readonly steers: ReadonlyArray<DistillSteer>;
}

export const guidanceText = (text: string) => scrubDashes(text.trim());

const normalized = (text: string) => guidanceText(text).toLowerCase();

export const textIssue = (text: string) =>
  Match.value(guidanceText(text)).pipe(
    Match.when(String.isEmpty, () => Option.some("A line is empty; write it or leave it out.")),
    Match.when(
      (fresh) => fresh.length > STORY_GUIDANCE_TEXT_MAX_LENGTH,
      (fresh) =>
        Option.some(
          `${quoted(fresh)} is longer than ${STORY_GUIDANCE_TEXT_MAX_LENGTH} characters; shorten it.`,
        ),
    ),
    Match.orElse(() => Option.none<string>()),
  );

export const steersByKey = (steers: ReadonlyArray<DistillSteer>) =>
  HashMap.fromIterable(Array.map(steers, (steer) => [steer.key, steer] as const));

export const linesByKey = (lines: ReadonlyArray<DistillLine>) =>
  HashMap.fromIterable(Array.map(lines, (line) => [line.key, line] as const));

export const citedSteers = (
  byKey: HashMap.HashMap<string, DistillSteer>,
  keys: ReadonlyArray<string>,
) => Array.filterMap(Array.dedupe(keys), (key) => HashMap.get(byKey, key));

const BY_STEER_AT = Order.mapInput(DateTime.Order, ({ at }: DistillSteer) => at);

const newestSteer = (steers: ReadonlyArray<DistillSteer>) =>
  Array.match(steers, {
    onEmpty: () => Option.none<DistillSteer>(),
    onNonEmpty: (cited) => Option.some(Array.max(cited, BY_STEER_AT)),
  });

const latestAt = (steers: ReadonlyArray<DistillSteer>) =>
  Option.map(newestSteer(steers), ({ at }) => at);

const assertedOf = (line: DistillLine) => Option.getOrElse(line.assertedAt, () => line.createdAt);

const contradictedBy = (line: DistillLine, cited: ReadonlyArray<DistillSteer>) =>
  pipe(
    newestSteer(cited),
    Option.filter(({ at }) => line.kind === "fact" && DateTime.greaterThan(at, assertedOf(line))),
    Option.map(({ id }) => id),
  );

const KIND_LABELS = {
  instruction: "an instruction",
  preference: "a preference",
  fact: "a fact",
} satisfies Record<StoryGuidanceKind, string>;

interface RetireIssueOptions {
  readonly line: DistillLine;
  readonly reason: StoryGuidanceRetireReason;
  readonly steers: ReadonlyArray<DistillSteer>;
}

export const retireIssue = ({ line, reason, steers }: RetireIssueOptions) => {
  const asserted = assertedOf(line);
  const newer = Array.some(steers, ({ at }) => DateTime.greaterThan(at, asserted));

  return line.kind === "fact"
    ? Option.liftPredicate(
        `${line.key} is a fact, so retire it only when a newer steer contradicts or replaces it.`,
        () => reason === "no_longer_relevant" || !newer,
      )
    : Option.liftPredicate(
        `${line.key} is ${KIND_LABELS[line.kind]}, and those don't expire on evidence. Retire it as superseded or no_longer_relevant, or keep it.`,
        () => reason === "contradicted_by_evidence",
      );
};

export const memoryFactFits = (text: string) =>
  String.isNonEmpty(text.trim()) && storyWordCount(text) <= STORY_MEMORY_FACT_MAX_WORDS;

export const planGuidance = (
  { lines, steers }: GuidanceRulesOptions,
  written: StoryGuidanceDistill,
) => {
  const byLine = linesByKey(lines);
  const bySteer = steersByKey(steers);
  const agentLine = (key: string) =>
    Option.filter(HashMap.get(byLine, key), ({ byPerson }) => !byPerson);
  const retireKeys = Array.map(written.retire, ({ id }) => id);

  const retires = Array.filterMap(
    Array.dedupeWith(written.retire, (left, right) => left.id === right.id),
    ({ id, reason }) =>
      pipe(
        agentLine(id),
        Option.filter((line) => Option.isNone(retireIssue({ line, reason, steers }))),
        Option.map(
          (line): GuidanceRetire => ({ id: line.id, reason, expectedUpdatedAt: line.updatedAt }),
        ),
      ),
  );
  const retired = HashSet.fromIterable(Array.map(retires, ({ id }) => id));
  const updates = Array.filterMap(
    Array.dedupeWith(written.update, (left, right) => left.id === right.id),
    ({ id, text, steerIds }) =>
      pipe(
        agentLine(id),
        Option.filter((line) => !Array.contains(retireKeys, line.key)),
        Option.flatMap((line) => {
          const cited = citedSteers(bySteer, steerIds);
          const fresh = guidanceText(text);

          return Option.liftPredicate(
            {
              id: line.id,
              text: fresh,
              steerIds: Array.dedupe([...line.steerIds, ...Array.map(cited, (steer) => steer.id)]),
              assertedAt:
                line.kind === "fact"
                  ? Option.orElse(latestAt(cited), () => line.assertedAt)
                  : Option.none(),
              expectedUpdatedAt: line.updatedAt,
              contradictedBy: contradictedBy(line, cited),
            } satisfies GuidanceUpdate,
            () => Option.isNone(textIssue(fresh)) && fresh !== line.text,
          );
        }),
      ),
  );
  const existing = HashSet.fromIterable(Array.map(lines, ({ text }) => normalized(text)));
  const adds = pipe(
    written.add,
    Array.filterMap(({ kind, text, steerIds }) => {
      const cited = citedSteers(bySteer, steerIds);
      const fresh = guidanceText(text);

      return Option.liftPredicate(
        {
          kind,
          text: fresh,
          steerIds: Array.map(cited, (steer) => steer.id),
          assertedAt: kind === "fact" ? latestAt(cited) : Option.none(),
        } satisfies GuidanceAdd,
        () =>
          Array.isNonEmptyReadonlyArray(cited) &&
          Option.isNone(textIssue(fresh)) &&
          !HashSet.has(existing, normalized(fresh)),
      );
    }),
    Array.dedupeWith((left, right) => normalized(left.text) === normalized(right.text)),
  );

  const remaining = Array.filter(lines, ({ id }) => !HashSet.has(retired, id));
  const lengthOf = HashMap.fromIterable(
    Array.map(lines, ({ id, text }) => [id, text.length] as const),
  );
  const [chars, keptUpdates] = Array.mapAccum(
    updates,
    Number.sumAll(Array.map(remaining, ({ text }) => text.length)),
    (total, update) => {
      const before = Option.getOrElse(HashMap.get(lengthOf, update.id), () => 0);
      const next = total - before + update.text.length;

      return next <= STORY_GUIDANCE_MAX_CHARS || update.text.length <= before
        ? [next, Option.some(update)]
        : [total, Option.none<GuidanceUpdate>()];
    },
  );
  const [, keptAdds] = Array.mapAccum(adds, { chars, count: remaining.length }, (room, add) => {
    const next = { chars: room.chars + add.text.length, count: room.count + 1 };

    return next.chars <= STORY_GUIDANCE_MAX_CHARS && next.count <= STORY_GUIDANCE_MAX_LINES
      ? [next, Option.some(add)]
      : [room, Option.none<GuidanceAdd>()];
  });

  return {
    adds: Array.getSomes(keptAdds),
    updates: Array.getSomes(keptUpdates),
    retires,
    memoryFacts: Array.dedupeWith(
      Array.filterMap(written.memoryFacts, ({ steerId, text }) =>
        Option.filter(
          Option.map(
            HashMap.get(bySteer, steerId),
            ({ id }): GuidanceMemoryFact => ({ steerId: id, text: guidanceText(text) }),
          ),
          () => memoryFactFits(text),
        ),
      ),
      (left, right) => left.steerId === right.steerId,
    ),
  } satisfies GuidancePlan;
};
