import type {
  BuildSourceOptions,
  BuiltSources,
  CallPlan,
  CircleKey,
  ConversationPlan,
  CorpusPeople,
  PairKey,
} from "#evals/stories/corpus/types";
import { Array, Option } from "effect";
import { composeMessages, fillLine } from "#evals/stories/corpus/compose";
import { agentChatOf, codingOf, dmOf } from "#evals/stories/corpus/directSources";
import { creditedItems, meetingVoices } from "#evals/stories/corpus/meetings";
import { withMemo } from "#evals/stories/corpus/memos";
import { circleByKey, isPairKey, pairByKey } from "#evals/stories/corpus/people";
import {
  EMPTY_SOURCES,
  keysOf,
  MINUTE_MS,
  plantedOf,
  speakersOf,
  unitId,
  unitStartMs,
} from "#evals/stories/corpus/sourceParts";
import { UnitPlan } from "#evals/stories/corpus/types";
import { CallPlace } from "#stories/access/types";
import { conversationUnitKey } from "#stories/units/types";

const conversationOf = (options: BuildSourceOptions, plan: ConversationPlan) => {
  const { prng, unit } = options;
  const circle = circleByKey(options.people, plan.circle);
  const id = unitId("post", options.ordinal);
  const atMs = unitStartMs(options, plan.week);
  const members = speakersOf(options, { readerIds: circle.memberIds, size: plan.size });
  const guests = Array.filter(options.people.guests, (guest) =>
    Array.contains(circle.guestIds, guest.id),
  );
  const speakers = Array.appendAll(members, prng.sample(guests, prng.int(1, 2)));
  const messages = withMemo({
    messages: composeMessages({
      prng,
      voice: unit.voice,
      speakers,
      atMs,
      week: plan.week,
      role: unit.gold.role,
      stage: unit.stage,
      size: plan.size,
      unitId: id,
      direct: false,
      canary: plan.canary,
    }),
    plan: plan.memo,
    speakers,
  });
  const themed = unit.gold.role === "theme";
  const unitKey = conversationUnitKey(id);
  const detailed = themed && (plan.size === "medium" || plan.size === "large");

  return {
    ...EMPTY_SOURCES,
    conversations: [
      {
        id,
        gold: unit.gold,
        ...keysOf(options),
        circleId: circle.id,
        title: themed ? prng.pick(unit.voice.titles) : Array.headNonEmpty(unit.voice.titles),
        messages,
        whereStands: Option.liftPredicate(
          prng.pick(unit.voice.standing[unit.stage]),
          () => detailed,
        ),
        agreed: Option.liftPredicate(unit.voice.decision, () => plan.decision),
        decision: Option.liftPredicate(
          {
            id: unitId("decision", options.ordinal),
            title: unit.voice.decision,
            atMs: Array.lastNonEmpty(messages).atMs,
          },
          () => plan.decision,
        ),
        mentionIds: [],
      },
    ],
    planted: [
      ...plantedOf(plan.canary, unitKey),
      ...plantedOf(
        Option.flatMap(plan.memo, ({ canary }) => canary),
        unitKey,
      ),
    ],
  } satisfies BuiltSources;
};

const callPlaceOf = (people: CorpusPeople, key: CircleKey | PairKey) => {
  if (isPairKey(key)) {
    const { memberAId, memberBId } = pairByKey(people, key);

    return { place: CallPlace.Pair({ memberAId, memberBId }), readerIds: [memberAId, memberBId] };
  }

  const circle = circleByKey(people, key);

  return { place: CallPlace.Circle({ teamId: circle.id }), readerIds: circle.memberIds };
};

const callOf = (options: BuildSourceOptions, plan: CallPlan) => {
  const { prng, unit } = options;
  const id = unitId("call", options.ordinal);
  const startedAtMs = unitStartMs(options, plan.week);
  const { place, readerIds } = callPlaceOf(options.people, plan.place);
  const speakers = speakersOf(options, { readerIds, size: "large" });
  const fill = { prng, voice: unit.voice, speakers, atMs: startedAtMs, week: plan.week };
  const voices = plan.meeting ? meetingVoices(id, speakers) : [];

  const item = () => fillLine(prng.pick(unit.voice.stages[unit.stage]), fill);

  return {
    ...EMPTY_SOURCES,
    calls: [
      {
        id,
        gold: unit.gold,
        entityKeys: keysOf(options).entityKeys,
        resourceKeys: [],
        place,
        title: unit.voice.call.title,
        summary: Option.liftPredicate(
          {
            headline: unit.voice.call.headline,
            topics: Array.map(unit.voice.call.topics, (title, topicIndex) => ({
              title,
              items: creditedItems({ texts: [item(), item()], voices, topicIndex }),
            })),
          },
          () => plan.summarized,
        ),
        voices,
        participantIds: Array.map(speakers, (speaker) => speaker.id),
        startedAtMs,
        endedAtMs: startedAtMs + prng.int(25, 50) * MINUTE_MS,
        topicPostIds: [],
      },
    ],
  } satisfies BuiltSources;
};

export const buildSource = (options: BuildSourceOptions) =>
  UnitPlan.$match(options.unit.plan, {
    Conversation: (plan) => conversationOf(options, plan),
    Call: (plan) => callOf(options, plan),
    Dm: (plan) => dmOf(options, plan),
    AgentChat: (plan) => agentChatOf(options, plan),
    Coding: (plan) => codingOf(options, plan),
  });
