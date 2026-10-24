import type {
  PromiseCase,
  PromiseExample,
  PromiseGold,
  PromiseSet,
  PromiseStored,
} from "#evals/structuring/promise/types";
import { describe, expect, it } from "@effect/vitest";
import {
  ChatMessageSchema,
  OpenPromiseSchema,
  PROMISE_TARGETS_MAX,
  PROMISE_TEXT_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import { Array, Option, Record, Schema } from "effect";
import { resolveDue } from "#dmExtras/promises/due";
import { HELDOUT_WEEK, TUNING_WEEK } from "#evals/structuring/promise/calendar";
import { promiseCases, promiseCast, promiseExamples } from "#evals/structuring/promise/examples";
import { labelledChangesOf, promiseTargetsOf } from "#evals/structuring/promise/input";
import { PROMISE_CATEGORIES, PROMISE_SETS } from "#evals/structuring/promise/types";

const CATEGORY_COUNTS: Readonly<Record<PromiseSet, Readonly<Record<string, number>>>> = {
  tuning: {
    plain: 17,
    relativeTime: 16,
    thirdParty: 12,
    offerConditional: 12,
    intention: 16,
    pastStatus: 12,
    question: 12,
    acceptance: 14,
    renegotiation: 11,
    jokeIdiom: 15,
    agentQuote: 11,
    callNoise: 16,
    groupCounterpart: 11,
    release: 17,
    storedChange: 28,
    quietChange: 10,
    informal: 18,
  },
  heldout: {
    plain: 6,
    relativeTime: 8,
    thirdParty: 6,
    offerConditional: 6,
    intention: 6,
    pastStatus: 6,
    question: 6,
    acceptance: 7,
    renegotiation: 5,
    jokeIdiom: 7,
    agentQuote: 5,
    callNoise: 7,
    groupCounterpart: 5,
    release: 8,
    storedChange: 13,
    quietChange: 5,
    informal: 6,
  },
};

const SOURCE_COUNTS = {
  tuning: { dm: 103, circleChat: 87, call: 58 },
  heldout: { dm: 45, circleChat: 40, call: 27 },
};

const KIND_COUNTS = {
  tuning: { window: 210, stored: 38 },
  heldout: { window: 94, stored: 18 },
};

const SHOWN_PROMISE_MINIMUMS = {
  tuning: { all: 64, dm: 24, circleChat: 18, call: 18 },
  heldout: { all: 30, dm: 10, circleChat: 11, call: 7 },
};

const DECOY_MINIMUMS = { tuning: 70, heldout: 34 };

const LABELLED_CHANGES = { tuning: 42, heldout: 18 };

const REACHABLE_CHANGES = { tuning: 32, heldout: 13 };

const RELEASE_HARD_NEGATIVE_MINIMUMS = { tuning: 12, heldout: 7 };

const MIN_CATEGORY_EXAMPLES = { tuning: 10, heldout: 5 };

const MAX_LINES = 6;

const MIN_SHARED_LINE_WORDS = 4;

const MONDAY = 1;

const DAY_MS = 86_400_000;

const RELEASE_PHRASES = ["no need to rush", "no need to reply", "don't bother with the"];

const LABEL_HINTS = [
  "decoy",
  "promise",
  "doubt",
  "quip",
  "remark",
  "relay",
  "timing",
  "maybe",
  "someday",
  "shipped",
  "sorted",
  "retired",
];

const LEAKY_ID = new RegExp(
  Array.join(
    [...Array.map(PROMISE_CATEGORIES, (category) => category.toLowerCase()), ...LABEL_HINTS],
    "|",
  ),
);

const anchorsOf = ({ messageId, alternateMessageIds }: PromiseGold) => [
  messageId,
  ...alternateMessageIds,
];

const targetIdsOf = (example: PromiseExample) =>
  Array.map(promiseTargetsOf(example), ({ message }) => message.id);

const countBy = <A>(items: ReadonlyArray<A>, key: (item: A) => string) =>
  Record.map(Array.groupBy(items, key), (group) => group.length);

const shownPromises = (examples: ReadonlyArray<PromiseExample>) =>
  Array.flatMap(examples, (example) => {
    const targetIds = targetIdsOf(example);

    return Array.filter(example.gold, (gold) =>
      Array.some(anchorsOf(gold), (anchor) => Array.contains(targetIds, anchor)),
    );
  });

const idsWhere = (
  examples: ReadonlyArray<PromiseExample>,
  broken: (example: PromiseExample) => boolean,
) => Array.map(Array.filter(examples, broken), ({ id }) => id);

const caseIdsWhere = (
  cases: ReadonlyArray<PromiseCase>,
  broken: (testCase: PromiseCase) => boolean,
) => Array.map(Array.filter(cases, broken), ({ id }) => id);

const messageOf = (example: PromiseExample, messageId: string) =>
  Array.findFirst(example.messages, ({ id }) => id === messageId);

const authorOf = (example: PromiseExample, messageId: string) =>
  Option.map(messageOf(example, messageId), ({ authorId }) => authorId);

const dueResolves = (example: PromiseExample, gold: PromiseGold) =>
  gold.due === null ||
  Option.isSome(
    Option.flatMap(messageOf(example, gold.messageId), ({ createdAt }) =>
      resolveDue({
        due: gold.due ?? { date: "", time: null },
        timeZone: Option.getOrNull(Record.get(example.timeZones, gold.ownerId)),
        messageAtMs: Date.parse(createdAt),
      }),
    ),
  );

const goldIsSound = (example: PromiseExample) => (gold: PromiseGold) => {
  const allowed = Array.filter(Record.keys(example.people), (id) => id !== gold.ownerId);
  const named = [...gold.counterpartIds, ...gold.optionalCounterpartIds];

  return (
    Array.every(anchorsOf(gold), (anchor) =>
      Option.contains(authorOf(example, anchor), gold.ownerId),
    ) &&
    (gold.replacesMessageId === null || Array.contains(anchorsOf(gold), gold.replacesMessageId)) &&
    Array.every(named, (id) => Array.contains(allowed, id)) &&
    Array.dedupe(named).length === named.length &&
    gold.text.length > 0 &&
    gold.text.length <= PROMISE_TEXT_MAX_LENGTH &&
    /^[A-Z]/.test(gold.text) &&
    !gold.text.endsWith(".") &&
    dueResolves(example, gold)
  );
};

const mayMakeChange = (stored: PromiseStored, authorId: string) => {
  const { expected } = stored;
  const byCounterpart = Array.contains(stored.counterpartIds, authorId);

  if (expected === null) return true;
  if (expected.kind === "done") return byCounterpart || authorId === stored.ownerId;

  return expected.route === "release" ? byCounterpart : authorId === stored.ownerId;
};

const storedIsSound = (example: PromiseExample) => (stored: PromiseStored) => {
  const { expected } = stored;
  const author = Option.flatMap(Option.fromNullable(expected), ({ messageId }) =>
    authorOf(example, messageId),
  );

  return (
    Schema.is(OpenPromiseSchema)({
      alias: stored.alias,
      ownerId: stored.ownerId,
      counterpartIds: stored.counterpartIds,
      text: stored.text,
      dueAt: stored.dueAt,
      saidAt: stored.saidAt,
    }) &&
    Array.every([stored.ownerId, ...stored.counterpartIds], (id) =>
      Record.has(example.people, id),
    ) &&
    !Array.contains(stored.counterpartIds, stored.ownerId) &&
    (stored.dueAt === null) === (stored.dueDate === null) &&
    Array.every(
      example.messages,
      ({ createdAt }) => Date.parse(createdAt) > Date.parse(stored.saidAt),
    ) &&
    (expected === null || Option.exists(author, (id) => mayMakeChange(stored, id)))
  );
};

const labelledChanges = (examples: ReadonlyArray<PromiseExample>) =>
  Array.flatMap(examples, (example) =>
    Array.map(labelledChangesOf(example), ({ where, reachable }) => ({
      label: `${example.id} (${where})`,
      category: example.category,
      reachable,
    })),
  );

describe.each(PROMISE_SETS)("promise examples: %s", (set) => {
  const cases = promiseCases(set);
  const examples = promiseExamples(set);

  it("has the examples it was written with, by category, by source and by kind", () => {
    expect(countBy(examples, ({ category }) => category)).toEqual(CATEGORY_COUNTS[set]);
    expect(countBy(examples, ({ source }) => source)).toEqual(SOURCE_COUNTS[set]);
    expect(countBy(examples, ({ kind }) => kind)).toEqual(KIND_COUNTS[set]);
    expect(
      Array.filter(
        PROMISE_CATEGORIES,
        (category) => (CATEGORY_COUNTS[set][category] ?? 0) < MIN_CATEGORY_EXAMPLES[set],
      ),
    ).toEqual([]);
  });

  it("decodes every example into valid chat messages in time order", () => {
    const messages = Array.flatMap(examples, ({ messages: window }) => window);

    expect(Schema.decodeUnknownSync(Schema.Array(ChatMessageSchema))(messages)).toEqual(messages);
    expect(
      idsWhere(
        examples,
        ({ messages: window }) =>
          window.length === 0 ||
          Array.some(
            window,
            ({ createdAt }, index) =>
              index > 0 && Date.parse(createdAt) <= Date.parse(window[index - 1]?.createdAt ?? ""),
          ),
      ),
    ).toEqual([]);
  });

  it("keeps every case to six lines from known people, with ids that say nothing about the label", () => {
    const cast = promiseCast(set);

    expect(
      caseIdsWhere(
        cases,
        ({ id, lines, present = [], zones = {}, stored = [] }) =>
          lines.length === 0 ||
          lines.length > MAX_LINES ||
          LEAKY_ID.test(id.toLowerCase()) ||
          Array.some(
            [
              ...Array.flatMap(lines, ({ by, mentions = [] }) => [by, ...mentions]),
              ...Array.flatMap(stored, ({ by, to }) => [by, ...to]),
              ...present,
              ...Record.keys(zones),
            ],
            (personId) => !Record.has(cast, personId),
          ),
      ),
    ).toEqual([]);
  });

  it("shapes each source the way production would see it", () => {
    expect(
      idsWhere(
        examples,
        ({ source, people, messages: window }) =>
          Array.some(window, ({ authorKind }) => authorKind !== "member") ||
          Array.some(window, ({ authorId }) => !Record.has(people, authorId)) ||
          (source === "dm" && Record.size(people) !== 2),
      ),
    ).toEqual([]);
    expect(
      caseIdsWhere(
        cases,
        ({ source, present, lines }) =>
          (source === "circleChat" && present !== undefined) ||
          (source === "call" &&
            Array.some(
              lines,
              ({ mentions, replyTo, atMinute }) =>
                mentions !== undefined || replyTo !== undefined || atMinute !== undefined,
            )),
      ),
    ).toEqual([]);
    expect(
      idsWhere(examples, (example) => targetIdsOf(example).length > PROMISE_TARGETS_MAX),
    ).toEqual([]);
  });

  it("labels promises on real lines, owned by their author, to people in the window, with a due time production accepts", () => {
    expect(
      idsWhere(
        examples,
        (example) =>
          !Array.every(example.gold, goldIsSound(example)) ||
          Array.dedupe(Array.flatMap(example.gold, anchorsOf)).length !==
            Array.flatMap(example.gold, anchorsOf).length,
      ),
    ).toEqual([]);
    expect(
      idsWhere(
        examples,
        ({ source, people, gold }) =>
          source === "dm" &&
          Array.some(
            gold,
            ({ ownerId, counterpartIds, optionalCounterpartIds }) =>
              optionalCounterpartIds.length > 0 ||
              counterpartIds.length !== 1 ||
              !Array.every(counterpartIds, (id) => id !== ownerId && Record.has(people, id)),
          ),
      ),
    ).toEqual([]);
  });

  it("labels stored promises and closures that production could hold and change", () => {
    expect(
      idsWhere(
        examples,
        (example) =>
          !Array.every(example.stored, storedIsSound(example)) ||
          Array.dedupe(Array.map(example.stored, ({ alias }) => alias)).length !==
            example.stored.length,
      ),
    ).toEqual([]);
    expect(
      idsWhere(examples, ({ closed, gold, messages: window }) =>
        Array.some(closed, ({ messageId, closedMessageId, ownerId, route }) => {
          const closing = Array.findFirst(window, ({ id }) => id === closedMessageId);
          const made = Array.findFirst(window, ({ id }) => id === messageId);

          return !(
            Option.exists(made, ({ authorId }) => authorId === ownerId) &&
            Option.exists(
              Option.all([made, closing]),
              ([promised, closedBy]) =>
                Date.parse(closedBy.createdAt) > Date.parse(promised.createdAt) &&
                (closedBy.authorId === ownerId) === (route === "owner"),
            ) &&
            !Array.some(gold, (label) => Array.contains(anchorsOf(label), messageId))
          );
        }),
      ),
    ).toEqual([]);
  });

  it("is at least half negatives, and its decoys all pass the production prefilter", () => {
    const decoys = Array.flatMap(examples, (example) => {
      const targetIds = targetIdsOf(example);

      return Array.map(example.decoyMessageIds, (id) => ({
        id,
        reachesModel: Array.contains(targetIds, id),
        isLabelled: Array.some(example.gold, (gold) => Array.contains(anchorsOf(gold), id)),
      }));
    });

    expect(
      Array.filter(examples, ({ gold }) => gold.length === 0).length * 2,
    ).toBeGreaterThanOrEqual(examples.length);
    expect(
      Array.filter(decoys, ({ reachesModel, isLabelled }) => !reachesModel || isLabelled),
    ).toEqual([]);
    expect(decoys.length).toBeGreaterThanOrEqual(DECOY_MINIMUMS[set]);
  });

  it("shows the model enough labelled promises in every source for recall to mean something", () => {
    const shown = shownPromises(examples);
    const minimums = SHOWN_PROMISE_MINIMUMS[set];

    expect(shown.length).toBeGreaterThanOrEqual(minimums.all);
    expect(
      shownPromises(Array.filter(examples, ({ source }) => source === "dm")).length,
    ).toBeGreaterThanOrEqual(minimums.dm);
    expect(
      shownPromises(Array.filter(examples, ({ source }) => source === "circleChat")).length,
    ).toBeGreaterThanOrEqual(minimums.circleChat);
    expect(
      shownPromises(Array.filter(examples, ({ source }) => source === "call")).length,
    ).toBeGreaterThanOrEqual(minimums.call);
  });

  it("labels changes the prefilter lets the model see, except the ones worded with no cue, and keeps at least half the stored-change examples unchanged", () => {
    const storedExamples = Array.filter(examples, ({ category }) => category === "storedChange");
    const changes = labelledChanges(examples);
    const unreachable = Array.filterMap(changes, ({ label, reachable }) =>
      Option.liftPredicate(label, () => !reachable),
    );
    const quiet = Array.filterMap(changes, ({ label, category }) =>
      Option.liftPredicate(label, () => category === "quietChange"),
    );

    expect(changes.length).toBe(LABELLED_CHANGES[set]);
    expect(unreachable).toEqual(quiet);
    expect(changes.length - unreachable.length).toBe(REACHABLE_CHANGES[set]);
    expect(
      Array.filter(storedExamples, ({ stored }) =>
        Array.every(stored, ({ expected }) => expected === null),
      ).length * 2,
    ).toBeGreaterThanOrEqual(storedExamples.length);
  });

  it("carries the release hard negatives: wording that must leave a promise open", () => {
    const lines = Array.flatMap(examples, ({ messages: window }) =>
      Array.map(window, ({ text }) => text.toLowerCase()),
    );
    const promiseKeptOpen = Array.filter(
      examples,
      ({ category, gold, stored }) =>
        (category === "release" && gold.length > 0) ||
        (category === "storedChange" && Array.every(stored, ({ expected }) => expected === null)),
    );

    expect(
      Array.filter(
        RELEASE_PHRASES,
        (phrase) => !Array.some(lines, (line) => line.includes(phrase)),
      ),
    ).toEqual([]);
    expect(promiseKeptOpen.length).toBeGreaterThanOrEqual(RELEASE_HARD_NEGATIVE_MINIMUMS[set]);
  });
});

describe("promise tuning and held-out sets", () => {
  const tuning = promiseExamples("tuning");
  const heldout = promiseExamples("heldout");

  it("share no example id, no person and no line of four words or more", () => {
    const tuningIds = Array.map(promiseCases("tuning"), ({ id }) => id);
    const heldoutIds = Array.map(promiseCases("heldout"), ({ id }) => id);
    const names = (set: PromiseSet) =>
      Array.filterMap(Record.values(promiseCast(set)), ({ name, kind }) =>
        Option.liftPredicate(name, () => kind === "member"),
      );
    const tuningLines = new Set(
      Array.flatMap(tuning, ({ messages }) =>
        Array.map(messages, ({ text }) => text.toLowerCase()),
      ),
    );

    expect(Array.dedupe([...tuningIds, ...heldoutIds]).length).toBe(
      tuningIds.length + heldoutIds.length,
    );
    expect(Array.intersection(names("tuning"), names("heldout"))).toEqual([]);
    expect(
      Array.filter(
        Array.flatMap(heldout, ({ messages }) => messages),
        ({ text }) =>
          text.split(" ").length >= MIN_SHARED_LINE_WORDS && tuningLines.has(text.toLowerCase()),
      ),
    ).toEqual([]);
  });

  it("pins both calendar weeks to the weekdays the labels assume", () => {
    expect(new Date(`${TUNING_WEEK.mon}T12:00:00.000Z`).getUTCDay()).toBe(MONDAY);
    expect(new Date(`${HELDOUT_WEEK.mon}T12:00:00.000Z`).getUTCDay()).toBe(MONDAY);
    expect(
      Array.map([TUNING_WEEK, HELDOUT_WEEK], (week) =>
        Array.map(
          Record.values(week),
          (date) =>
            (Date.parse(`${date}T00:00:00.000Z`) - Date.parse(`${week.mon}T00:00:00.000Z`)) /
            DAY_MS,
        ),
      ),
    ).toEqual([
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    ]);
  });
});
