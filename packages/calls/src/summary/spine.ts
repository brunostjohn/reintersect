import type { CallPurpose, CallSummary, CallSummaryItem } from "#schema/summary";
import type { CallSummaryItemRef, CallSummaryNextStepRef, CallSummarySpineSection } from "./types";
import { Array, Option, Order, pipe } from "effect";
import { callSummaryHandleSide } from "./items";

type ItemOf<Tag extends CallSummaryItem["_tag"]> = Extract<CallSummaryItem, { readonly _tag: Tag }>;

type SectionBuilder = (summary: CallSummary) => CallSummarySpineSection;

const LESSON_TONE_RANK = { change: 0, problem: 1, worked: 2 } as const;

const sideRank = (handle: string | null) =>
  Option.match(Option.fromNullable(callSummaryHandleSide(handle)), {
    onNone: () => 2,
    onSome: (side) => (side === "them" ? 0 : 1),
  });

const isItemOf =
  <Tag extends CallSummaryItem["_tag"]>(tag: Tag) =>
  (item: CallSummaryItem): item is ItemOf<Tag> =>
    item._tag === tag;

const itemRefs = <Tag extends CallSummaryItem["_tag"]>(summary: CallSummary, tag: Tag) =>
  Array.flatMap(summary.topics, (topic, topicIndex) =>
    Array.filterMap(topic.items, (item, itemIndex) =>
      pipe(
        Option.liftPredicate(item, isItemOf(tag)),
        Option.map(
          (match): CallSummaryItemRef<ItemOf<Tag>> => ({
            topic,
            item: match,
            target: { _tag: "item", topic: topicIndex, item: itemIndex },
          }),
        ),
      ),
    ),
  );

const nextStepRefs = (summary: CallSummary) =>
  Array.map(
    summary.nextSteps,
    (nextStep, index): CallSummaryNextStepRef => ({
      nextStep,
      target: { _tag: "nextStep", index },
    }),
  );

const THEIRS_FIRST = Order.mapInput(Order.number, (ref: CallSummaryNextStepRef) =>
  sideRank(ref.nextStep.owner),
);

const CLAIMS_THEIRS_FIRST = Order.mapInput(
  Order.number,
  (ref: CallSummaryItemRef<ItemOf<"claim">>) => sideRank(ref.item.statedBy),
);

const BACKED_FIRST = Order.mapInput(
  Order.reverse(Order.boolean),
  (ref: CallSummaryItemRef<ItemOf<"idea">>) => ref.item.backed,
);

const UNADDRESSED_FIRST = Order.mapInput(
  Order.boolean,
  (ref: CallSummaryItemRef<ItemOf<"concern">>) => ref.item.addressed,
);

const BY_LESSON_TONE = Order.mapInput(
  Order.number,
  (ref: CallSummaryItemRef<ItemOf<"lesson">>) => LESSON_TONE_RANK[ref.item.tone],
);

const nextSteps: SectionBuilder = (summary) => ({
  kind: "nextSteps",
  entries: nextStepRefs(summary),
});

const theirNextStepsFirst: SectionBuilder = (summary) => ({
  kind: "nextSteps",
  entries: Array.sort(nextStepRefs(summary), THEIRS_FIRST),
});

const agreed: SectionBuilder = (summary) => ({
  kind: "agreed",
  entries: itemRefs(summary, "agreement"),
});

const openQuestions: SectionBuilder = (summary) => ({
  kind: "openQuestions",
  entries: Array.filter(itemRefs(summary, "question"), ({ item }) => item.answer === null),
});

const ideas: SectionBuilder = (summary) => ({
  kind: "ideas",
  entries: Array.sort(itemRefs(summary, "idea"), BACKED_FIRST),
});

const lessons: SectionBuilder = (summary) => ({
  kind: "lessons",
  entries: Array.sort(itemRefs(summary, "lesson"), BY_LESSON_TONE),
});

const blocked: SectionBuilder = (summary) => ({
  kind: "blocked",
  entries: Array.filter(itemRefs(summary, "update"), ({ item }) => item.status === "blocked"),
});

const quotes: SectionBuilder = (summary) => ({
  kind: "quotes",
  entries: itemRefs(summary, "quote"),
});

const concerns: SectionBuilder = (summary) => ({
  kind: "concerns",
  entries: itemRefs(summary, "concern"),
});

const unaddressedConcernsFirst: SectionBuilder = (summary) => ({
  kind: "concerns",
  entries: Array.sort(itemRefs(summary, "concern"), UNADDRESSED_FIRST),
});

const offer: SectionBuilder = (summary) => ({
  kind: "offer",
  entries: Array.filter(
    itemRefs(summary, "figure"),
    ({ item }) => callSummaryHandleSide(item.statedBy) === "them",
  ),
});

const claims: SectionBuilder = (summary) => ({
  kind: "claims",
  entries: Array.sort(itemRefs(summary, "claim"), CLAIMS_THEIRS_FIRST),
});

const PURPOSE_SECTIONS: Record<CallPurpose, readonly SectionBuilder[]> = {
  decide: [agreed, nextSteps, openQuestions],
  explore: [ideas, nextSteps, openQuestions],
  review: [lessons, agreed, nextSteps],
  sync: [blocked, nextSteps, agreed],
  learn: [quotes, concerns, nextSteps],
  pitched: [theirNextStepsFirst, unaddressedConcernsFirst, openQuestions],
  assess: [offer, theirNextStepsFirst, claims, concerns],
};

export const callSummarySpine = (summary: CallSummary) =>
  pipe(
    summary.purposes,
    Array.flatMap((purpose) => PURPOSE_SECTIONS[purpose]),
    Array.map((build) => build(summary)),
    Array.dedupeWith((left, right) => left.kind === right.kind),
    Array.filter((section) => section.entries.length > 0),
  );
