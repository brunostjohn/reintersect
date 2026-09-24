import type { FoundPerson } from "@reintersect/agent-memory";
import type { SearchAnswerMemory } from "#searchAnswer/citations";
import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { AgentMemory } from "@reintersect/agent-memory";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { Api } from "#api";
import { memoryExtrasEnabled } from "#memoryExtrasFlag";
import { CurrentPaid } from "#middleware/index";
import { decisionCitation } from "#searchAnswer/citations";
import { memberCircleIds, memberScopes, memoryDecisions } from "#searchAnswer/retrieval";

const MEMORY_LIMIT = 8;
const MEMORY_HOPS = 0;
const DECISION_LIMIT = 3;
const OWNER_LIMIT = 2;

const nothingSettled = HttpServerResponse.empty({ status: 204 });

interface SettledDecisionsOptions {
  readonly circleIds: ReadonlyArray<string>;
  readonly memories: ReadonlyArray<SearchAnswerMemory>;
}

const settledDecisions = Effect.fn("search.settled.decisions")(function* ({
  circleIds,
  memories,
}: SettledDecisionsOptions) {
  const decisions = yield* memoryDecisions({
    circleIds,
    memoryIds: memories.map(({ id }) => id),
  });

  return pipe(
    memories,
    Array.filterMap(({ id }) => HashMap.get(decisions, id)),
    Array.dedupeWith((left, right) => left.decisionId === right.decisionId),
    Array.take(DECISION_LIMIT),
    Array.map(decisionCitation),
  );
});

const settledOwners = (people: ReadonlyArray<FoundPerson>) =>
  Array.filterMap(people, ({ facts, memberId, name }) =>
    pipe(
      Option.all({ fact: Array.head(facts), owner: Option.fromNullable(memberId) }),
      Option.map(({ fact, owner }) => ({
        memberId: owner,
        name,
        fact: fact.text,
        memoryId: fact.id,
      })),
    ),
  );

export const searchSettledHandler = HttpApiBuilder.handler(
  Api,
  "Search",
  "searchSettled",
  Effect.fn("search.settled")(
    function* ({ payload: { query } }) {
      const { member, org, user } = yield* CurrentPaid;
      const agentMemory = yield* AgentMemory;

      const extrasEnabled = yield* memoryExtrasEnabled({ org, user });

      if (!extrasEnabled) return nothingSettled;

      const circleIds = yield* memberCircleIds(member.id);
      const scopes = memberScopes({ circleIds, memberId: member.id, orgId: org.id });
      const subject = { memberId: member.id, orgId: org.id, userId: user.id };
      const [memories, people] = yield* Effect.all(
        [
          agentMemory.retrieve({
            entityIndex: false,
            hops: MEMORY_HOPS,
            limit: MEMORY_LIMIT,
            query,
            scopes,
            subject,
          }),
          agentMemory.entities.findPeople({ limit: OWNER_LIMIT, scopes, subject, topic: query }),
        ],
        { concurrency: 2 },
      );

      const decisions = yield* settledDecisions({ circleIds, memories });
      const owners = settledOwners(people);

      if (decisions.length === 0 && owners.length === 0) return nothingSettled;

      yield* Effect.annotateCurrentSpan({
        "search.settled.decisions": decisions.length,
        "search.settled.member_id": member.id,
        "search.settled.owners": owners.length,
      });

      return { decisions, owners };
    },
    (effect) =>
      effect.pipe(
        Effect.catchAll((error) =>
          Effect.logWarning("The settled rows could not be gathered", error).pipe(
            Effect.as(nothingSettled),
          ),
        ),
      ),
  ),
);
