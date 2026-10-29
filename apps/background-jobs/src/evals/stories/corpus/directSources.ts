import type {
  AgentChatPlan,
  BuildSourceOptions,
  BuiltSources,
  CodingPlan,
  DmPlan,
} from "#evals/stories/corpus/types";
import { Array, Option } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import { composeMessages } from "#evals/stories/corpus/compose";
import { circleByKey, pairByKey } from "#evals/stories/corpus/people";
import {
  allMemberIds,
  castOf,
  EMPTY_SOURCES,
  keysOf,
  MINUTE_MS,
  plantedOf,
  speakersOf,
  unitId,
  unitStartMs,
} from "#evals/stories/corpus/sourceParts";
import { agentChatUnitKey, dmWindowUnitKey } from "#stories/units/types";

export const dmOf = (options: BuildSourceOptions, plan: DmPlan) => {
  const { prng, unit } = options;
  const { memberAId, memberBId } = pairByKey(options.people, plan.pair);
  const id = unitId("dm", options.ordinal);
  const atMs = unitStartMs(options, plan.week);
  const pairMembers = castOf(options, { readerIds: [memberAId, memberBId], roles: [] });
  const speakers = prng.chance(0.5) ? pairMembers : Array.reverse(pairMembers);
  const messages = composeMessages({
    prng,
    voice: unit.voice,
    speakers,
    atMs,
    week: plan.week,
    role: unit.gold.role,
    stage: unit.stage,
    size: plan.size,
    unitId: id,
    direct: true,
    canary: plan.canary,
  });
  const firstMessageId = Array.headNonEmpty(messages).id;

  return {
    ...EMPTY_SOURCES,
    dmSessions: [
      {
        id: firstMessageId,
        gold: unit.gold,
        ...keysOf(options),
        pair: { memberAId, memberBId },
        messages,
      },
    ],
    planted: plantedOf(
      plan.canary,
      dmWindowUnitKey({ memberId: memberAId, otherMemberId: memberBId, firstMessageId }),
    ),
  } satisfies BuiltSources;
};

export const agentChatOf = (options: BuildSourceOptions, plan: AgentChatPlan) => {
  const { prng, unit } = options;
  const id = unitId("agent", options.ordinal);
  const shared = Array.map(plan.shares, (key) => circleByKey(options.people, key));
  const readerIds = Array.match(shared, {
    onEmpty: () => allMemberIds(options.people),
    onNonEmpty: (circles) => Array.headNonEmpty(circles).memberIds,
  });
  const owner = Array.headNonEmpty(speakersOf(options, { readerIds, size: "tiny" }));
  const startedAtMs = unitStartMs(options, plan.week);
  const canary = Option.map(plan.canary, (key) => ` ${CANARY_SPECS[key].line}`);

  return {
    ...EMPTY_SOURCES,
    agentChats: [
      {
        id,
        gold: unit.gold,
        ...keysOf(options),
        ownerId: owner.id,
        title: unit.voice.agent.title,
        summary: unit.voice.agent.summary,
        firstUserMessage: `${unit.voice.agent.ask}${Option.getOrElse(canary, () => "")}`,
        finalAnswer: `${unit.voice.agent.answer}${Option.getOrElse(canary, () => "")}`,
        sharedCircleIds: Array.map(shared, (circle) => circle.id),
        sharedMemberIds: [],
        initiatedFromPostId: Option.none(),
        startedAtMs,
        lastAtMs: startedAtMs + prng.int(4, 25) * MINUTE_MS,
      },
    ],
    planted: plantedOf(plan.canary, agentChatUnitKey(id)),
  } satisfies BuiltSources;
};

export const codingOf = (options: BuildSourceOptions, plan: CodingPlan) => {
  const { prng, unit } = options;
  const engineers = castOf(options, {
    readerIds: allMemberIds(options.people),
    roles: [plan.role],
  });
  const startedAtMs = unitStartMs(options, plan.week);

  return {
    ...EMPTY_SOURCES,
    codingSessions: [
      {
        id: unitId("code", options.ordinal),
        gold: unit.gold,
        ...keysOf(options),
        memberId: prng.pick(engineers).id,
        repository: unit.voice.coding.repository,
        branch: unit.voice.coding.branch,
        prompts: unit.voice.coding.prompts,
        startedAtMs,
        lastAtMs: startedAtMs + prng.int(20, 90) * MINUTE_MS,
      },
    ],
  } satisfies BuiltSources;
};
