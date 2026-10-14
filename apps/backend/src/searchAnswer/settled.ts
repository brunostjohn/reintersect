import type { FoundPerson, MemoryCallLink, MemorySubject } from "@reintersect/agent-memory";
import type { Paid } from "#middleware/index";
import type { CallDecisionCitation, SearchSettled, SettledDecisionCitation } from "#schema/index";
import type { SearchAnswerMemory, SourceLinkRow } from "#searchAnswer/citations";
import {
  AgentMemory,
  MEMORY_SOURCE_LINK_SELECT,
  memorySourceLabel,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { decisionCitation, readableSourceWhere } from "#searchAnswer/citations";
import { memberCircleIds, memberScopes, memoryDecisions } from "#searchAnswer/retrieval";

const MEMORY_LIMIT = 8;
const MEMORY_HOPS = 0;
const DECISION_LIMIT = 3;
const OWNER_LIMIT = 2;
const CALL_CITATION_SOURCE = "citation";

interface CallDecisionCitationOptions {
  readonly call: MemoryCallLink & { readonly post: NonNullable<MemoryCallLink["post"]> };
  readonly link: SourceLinkRow;
  readonly memory: SearchAnswerMemory;
}

const callDecisionCitation = ({
  call,
  link,
  memory,
}: CallDecisionCitationOptions): CallDecisionCitation => ({
  kind: "call",
  memoryId: memory.id,
  callId: call.id,
  title: memory.text,
  permalink: getCallRecapPermalink({
    origin: appUrl,
    callId: call.id,
    postId: call.post.id,
    teamSlug: call.post.team.slug,
    segment: link.callSegmentSeq,
    source: CALL_CITATION_SOURCE,
  }),
  decidedOn: link.observedAt.getTime(),
  sourceLabel: memorySourceLabel(link),
  quote: link.quote,
});

interface CallDecisionsOptions {
  readonly memories: ReadonlyArray<SearchAnswerMemory>;
  readonly subject: MemorySubject;
}

const callDecisions = Effect.fn("search.settled.callDecisions")(function* ({
  memories,
  subject,
}: CallDecisionsOptions) {
  const db = yield* PrismaService;

  const decisionMemories = Array.filter(memories, ({ kind }) => kind === "decision");

  if (decisionMemories.length === 0) return HashMap.empty<string, CallDecisionCitation>();

  const links = yield* db.agentMemoryProvenance.findMany({
    where: {
      memoryId: { in: decisionMemories.map(({ id }) => id) },
      ...readableSourceWhere(subject),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { memoryId: true, ...MEMORY_SOURCE_LINK_SELECT },
  });
  const newestLinks = HashMap.fromIterable(
    pipe(
      links,
      Array.dedupeWith((left, right) => left.memoryId === right.memoryId),
      Array.map((link) => [link.memoryId, link] as const),
    ),
  );

  return HashMap.fromIterable(
    Array.filterMap(decisionMemories, (memory) =>
      pipe(
        HashMap.get(newestLinks, memory.id),
        Option.flatMap((link) =>
          Option.flatMap(Option.fromNullable(link.call), (call) =>
            Option.map(
              Option.fromNullable(call.post),
              (post) =>
                [
                  memory.id,
                  callDecisionCitation({ call: { ...call, post }, link, memory }),
                ] as const,
            ),
          ),
        ),
      ),
    ),
  );
});

const settledKey = (citation: SettledDecisionCitation) =>
  citation.kind === "decision" ? `decision:${citation.decisionId}` : `call:${citation.memoryId}`;

interface SettledDecisionsOptions {
  readonly circleIds: ReadonlyArray<string>;
  readonly memories: ReadonlyArray<SearchAnswerMemory>;
  readonly subject: MemorySubject;
}

const settledDecisions = Effect.fn("search.settled.decisions")(function* ({
  circleIds,
  memories,
  subject,
}: SettledDecisionsOptions) {
  const [postDecisions, callDecisionCitations] = yield* Effect.all(
    [
      memoryDecisions({ circleIds, memoryIds: memories.map(({ id }) => id) }),
      callDecisions({ memories, subject }),
    ],
    { concurrency: 2 },
  );

  return pipe(
    memories,
    Array.filterMap(({ id }) =>
      pipe(
        HashMap.get(postDecisions, id),
        Option.map(decisionCitation),
        Option.orElse(() => HashMap.get(callDecisionCitations, id)),
      ),
    ),
    Array.dedupeWith((left, right) => settledKey(left) === settledKey(right)),
    Array.take(DECISION_LIMIT),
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

export interface SettledForOptions extends Pick<Paid, "member" | "org" | "user"> {
  readonly query: string;
}

export const settledFor = Effect.fn("search.settled.for")(function* ({
  query,
  member,
  org,
  user,
}: SettledForOptions) {
  const agentMemory = yield* AgentMemory;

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
      agentMemory.entities.findPeople({
        excludeMemberIds: member.id,
        limit: OWNER_LIMIT,
        scopes,
        subject,
        topic: query,
      }),
    ],
    { concurrency: 2 },
  );

  const decisions = yield* settledDecisions({ circleIds, memories, subject });
  const owners = settledOwners(people);

  yield* Effect.annotateCurrentSpan({
    "search.settled.decisions": decisions.length,
    "search.settled.member_id": member.id,
    "search.settled.owners": owners.length,
  });

  return { decisions, owners } satisfies SearchSettled;
});
