import type { Prisma } from "@reintersect/database/generatedClient";
import type { AgentConversationSpec } from "./agentChats";
import type { InstancePlan } from "./instancePlan";
import type { SeedProfile } from "./profile";
import { createPrng, isEventKind } from "@reintersect/chat-structuring/script";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, HashMap, Option, pipe } from "effect";
import {
  AGENT_ANTHROPIC_SHARE,
  AGENT_ARCHIVED_SHARE,
  AGENT_CONVERSATION_TYPE_WEIGHTS,
  AGENT_ERROR_SHARE,
  AGENT_HOUR_WEIGHTS,
  AGENT_REASONING_WEIGHTS,
  AGENT_SHARED_TO_CIRCLE_SHARE,
  AGENT_TURNS_PER_CONVERSATION,
  AGENT_WEEKDAY_WEIGHTS,
  quantileAt,
} from "./calibration";
import { postIds } from "./chatRows";
import { topMembers } from "./decisions";
import { combineSeed, hashKey, seedId } from "./ids";
import { visibleEvents } from "./messages";
import { weightedMoment } from "./moments";
import { personByKey } from "./people";

const TOPICS = [
  "Why are invite emails landing in spam?",
  "Draft the release notes for this week",
  "Find every caller of the digest scheduler",
  "Compare Postgres connection pooling options",
  "Summarise yesterday's incident thread",
  "Turn these notes into a design doc",
  "What changed in the Zero upgrade?",
  "Write a migration plan for the lock table",
  "Explain this stack trace from the worker",
  "Audit the search tenant token rules",
  "Rewrite the onboarding email in a warmer voice",
  "Plan the pricing page experiment",
  "Check the SDK changelog for breaking changes",
  "Benchmark the export job on a large circle",
  "Review the webhook retry policy",
  "Outline the SOC 2 evidence we still need",
] as const;

interface PersonalSpecsOptions {
  readonly profile: SeedProfile;
  readonly nowMs: number;
  readonly circleTeamIds: (memberId: string) => ReadonlyArray<string>;
}

export const personalAgentSpecs = ({ profile, nowMs, circleTeamIds }: PersonalSpecsOptions) =>
  Array.flatMap(profile.agentChats, ({ personKey, conversations }) =>
    pipe(
      personByKey(profile.people, personKey),
      Option.match({
        onNone: () => [],
        onSome: ({ memberId }) =>
          Array.map(
            Array.filter(
              Array.range(1, Math.max(1, conversations)),
              (index) => index <= conversations,
            ),
            (index): AgentConversationSpec => {
              const key = `agent:${personKey}:${index}`;
              const prng = createPrng(combineSeed(profile.seed, key));
              const teams = circleTeamIds(memberId);
              const shared = prng.chance(AGENT_SHARED_TO_CIRCLE_SHARE) && teams.length > 0;

              return {
                id: seedId(`${profile.idPrefix}g`, key),
                memberId,
                organizationId: profile.orgId,
                title: TOPICS[(hashKey(key) + index) % TOPICS.length] ?? TOPICS[0],
                purpose: "chat",
                conversationType: prng.weighted(
                  AGENT_CONVERSATION_TYPE_WEIGHTS,
                  ([, weight]) => weight,
                )[0],
                anthropic: prng.chance(AGENT_ANTHROPIC_SHARE),
                reasoningEffort: prng.weighted(AGENT_REASONING_WEIGHTS, ([, weight]) => weight)[0],
                createdAt: weightedMoment({
                  prng,
                  nowMs,
                  days: profile.days,
                  weekdayWeights: AGENT_WEEKDAY_WEIGHTS,
                  hourWeights: AGENT_HOUR_WEIGHTS,
                }),
                turns: Math.max(
                  1,
                  Math.round(quantileAt(AGENT_TURNS_PER_CONVERSATION, prng.float())),
                ),
                archived: prng.chance(AGENT_ARCHIVED_SHARE),
                hasError: prng.chance(AGENT_ERROR_SHARE),
                initiatedFromPostId: null,
                shareTeamId: shared ? (teams[prng.int(0, teams.length - 1)] ?? null) : null,
                seed: prng.int(1, 2 ** 30),
              };
            },
          ),
      }),
    ),
  );

export const scriptRuns = (plan: InstancePlan) => {
  const runs = Array.filter(visibleEvents(plan.context), isEventKind("agentRun"));
  const keyed = postIds(plan);
  const starts = Array.dedupeWith(
    Array.filter(runs, ({ state }) => state === "started"),
    (a, b) => a.runId === b.runId,
  );

  return Array.filterMap(starts, (start) =>
    Option.map(HashMap.get(keyed, start.conversation), (postId) => {
      const conversation = Array.findFirst(
        plan.conversations,
        ({ key }) => key === start.conversation,
      );
      const memberId = pipe(
        conversation,
        Option.flatMap((found) => Array.head(topMembers(found))),
        Option.getOrElse(() => plan.context.organizerMemberId),
      );
      const failed = Array.some(runs, (run) => run.runId === start.runId && run.state === "failed");
      const startedAt = plan.context.instance.startMs + start.atMs;
      const spec: AgentConversationSpec = {
        id: plan.context.id(`run:${start.runId}`),
        memberId,
        organizationId: plan.context.organizationId,
        title: start.title,
        purpose: "execute",
        conversationType: "reintersect",
        anthropic: true,
        reasoningEffort: "high",
        createdAt: startedAt,
        turns: 1,
        archived: false,
        hasError: failed,
        initiatedFromPostId: postId,
        shareTeamId: plan.context.teamId,
        seed: hashKey(start.runId),
      };
      const eventId = deterministicUlid(startedAt, `run-started:${spec.id}`);

      return {
        spec,
        event: {
          id: eventId,
          kind: "agentExecutionStarted",
          rootPostId: postId,
          sortPath: eventId,
          agentConversationId: spec.id,
          actorMemberId: memberId,
        } satisfies Prisma.TeamMessageBoardPostEventCreateManyInput,
      };
    }),
  );
};
