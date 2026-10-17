import type { MemoryScope, MemorySubject } from "@reintersect/agent-memory";
import type {
  MemoryBenchmarkCase,
  MemoryBenchPerson,
  MemoryBenchSession,
} from "#evals/memory/bench/types";
import { PrismaService } from "@reintersect/database";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { deleteMemoryBenchIndexDocuments } from "#evals/memory/bench/ingest/cleanup";
import { deterministicMemoryEvalId } from "#evals/memory/extraction/identifierMapping";

const SCRATCH_WORKSPACE_NAME = "Benchmark";
const SCRATCH_MEMBER_ROLE = "owner";
const SCRATCH_TEAM_ROLE = "member";
const SCRATCH_TEAM_EMOJI = "";
const SCRATCH_EMAIL_DOMAIN = "benchmark.invalid";
const TURN_STEP_MS = 1000;

class MemoryBenchCaseWithoutPeopleError extends Schema.TaggedError<MemoryBenchCaseWithoutPeopleError>()(
  "MemoryBenchCaseWithoutPeopleError",
  { caseId: Schema.String },
) {}

export interface MemoryBenchScratch {
  readonly organizationId: string;
  readonly subject: MemorySubject;
  readonly memberIdByHandle: ReadonlyMap<string, string>;
  readonly userIdByHandle: ReadonlyMap<string, string>;
  readonly teamIdByHandle: ReadonlyMap<string, string>;
  readonly sessionConversationIds: ReadonlyMap<string, string>;
  readonly turnMessageIds: ReadonlyMap<string, string>;
}

export interface PrepareMemoryBenchCaseOptions {
  readonly benchCase: MemoryBenchmarkCase;
}

export const memoryBenchTurnKey = (sessionId: string, turnId: string) => `${sessionId}:${turnId}`;

export const memoryBenchPeople = (
  benchCase: MemoryBenchmarkCase,
): ReadonlyArray<MemoryBenchPerson> =>
  Array.filter(benchCase.people, (person) => person.role === "person");

export const memoryBenchScopes = (scratch: MemoryBenchScratch): ReadonlyArray<MemoryScope> => [
  ...Array.map(
    [...scratch.memberIdByHandle.values()],
    (memberId): MemoryScope => ({
      kind: "member",
      organizationId: scratch.organizationId,
      memberId,
    }),
  ),
  ...Array.map(
    [...scratch.teamIdByHandle.values()],
    (teamId): MemoryScope => ({
      kind: "circle",
      organizationId: scratch.organizationId,
      teamId,
    }),
  ),
  { kind: "workspace", organizationId: scratch.organizationId },
];

export const memoryBenchMemberId = (scratch: MemoryBenchScratch, speaker: string) =>
  Option.fromNullable(scratch.memberIdByHandle.get(speaker));

const scratchId = (caseId: string, slug: string) => deterministicMemoryEvalId(caseId, slug);

const scratchUserId = (caseId: string, handle: string) => scratchId(caseId, `user:${handle}`);

export const memoryBenchSubjects = (
  benchCase: MemoryBenchmarkCase,
  scratch: MemoryBenchScratch,
): ReadonlyArray<MemorySubject> =>
  pipe(
    memoryBenchPeople(benchCase),
    Array.filterMap((person) =>
      pipe(
        Option.all([
          memoryBenchMemberId(scratch, person.handle),
          Option.fromNullable(scratch.userIdByHandle.get(person.handle)),
        ]),
        Option.map(([memberId, userId]) => ({
          memberId,
          orgId: scratch.organizationId,
          userId,
        })),
      ),
    ),
  );

const turnDocument = (text: string) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: text.length === 0 ? [] : [{ type: "text", text }],
    },
  ],
});

interface ScratchPerson {
  readonly handle: string;
  readonly memberId: string;
  readonly name: string;
  readonly userId: string;
}

const scratchPeople = (benchCase: MemoryBenchmarkCase): ReadonlyArray<ScratchPerson> =>
  Array.map(memoryBenchPeople(benchCase), (person) => ({
    handle: person.handle,
    memberId: scratchId(benchCase.caseId, `member:${person.handle}`),
    name: person.name,
    userId: scratchUserId(benchCase.caseId, person.handle),
  }));

export interface InsertMemoryBenchSessionsOptions {
  readonly memberIdByHandle: ReadonlyMap<string, string>;
  readonly organizationId: string;
  readonly ownerMemberId: string;
  readonly scratchKey: string;
  readonly sessions: ReadonlyArray<MemoryBenchSession>;
}

export const insertMemoryBenchSessions = Effect.fn("evals.memory.bench.insertSessions")(function* ({
  memberIdByHandle,
  organizationId,
  ownerMemberId,
  scratchKey,
  sessions,
}: InsertMemoryBenchSessionsOptions) {
  const db = yield* PrismaService;

  const conversations = Array.map(sessions, (session) => ({
    conversationId: scratchId(scratchKey, `conversation:${session.id}`),
    session,
  }));
  const messages = pipe(
    conversations,
    Array.flatMap(({ conversationId, session }) =>
      pipe(
        session.turns,
        Array.filterMap((turn, index) =>
          pipe(
            Option.fromNullable(memberIdByHandle.get(turn.speaker)),
            Option.map((authorId) => ({
              authorId,
              content: turnDocument(turn.text),
              conversationId,
              createdAt: new Date(session.date.getTime() + index * TURN_STEP_MS),
              id: scratchId(scratchKey, `message:${memoryBenchTurnKey(session.id, turn.id)}`),
              turnKey: memoryBenchTurnKey(session.id, turn.id),
            })),
          ),
        ),
      ),
    ),
  );

  yield* db.memberAgentConversation.createMany({
    data: Array.map(conversations, ({ conversationId, session }) => ({
      id: conversationId,
      memberId: ownerMemberId,
      organizationId,
      purpose: "chat" as const,
      title: session.id,
      hasMultipleParticipants: memberIdByHandle.size > 1,
      createdAt: session.date,
      lastMessageAt: session.date,
    })),
    skipDuplicates: true,
  });
  yield* db.memberAgentConversationUserMessage.createMany({
    data: Array.map(messages, ({ authorId, content, conversationId, createdAt, id }) => ({
      id,
      conversationId,
      authorId,
      content,
      createdAt,
      updatedAt: createdAt,
    })),
    skipDuplicates: true,
  });

  return {
    sessionConversationIds: new Map(
      Array.map(
        conversations,
        ({ conversationId, session }) => [session.id, conversationId] as const,
      ),
    ),
    turnMessageIds: new Map(Array.map(messages, ({ id, turnKey }) => [turnKey, id] as const)),
  };
});

export const prepareMemoryBenchCase = Effect.fn("evals.memory.bench.prepareCase")(function* ({
  benchCase,
}: PrepareMemoryBenchCaseOptions) {
  const db = yield* PrismaService;

  const people = scratchPeople(benchCase);
  const owner = yield* Option.match(Array.head(people), {
    onNone: () => new MemoryBenchCaseWithoutPeopleError({ caseId: benchCase.caseId }),
    onSome: Effect.succeed,
  });
  const organizationId = scratchId(benchCase.caseId, "organization");
  const memberIdByHandle = new Map(
    Array.map(people, ({ handle, memberId }) => [handle, memberId] as const),
  );
  const userIdByHandle = new Map(
    Array.map(people, ({ handle, userId }) => [handle, userId] as const),
  );
  const teams = Array.map(benchCase.circles, ({ handle, name }) => ({
    handle,
    name,
    teamId: scratchId(benchCase.caseId, `team:${handle}`),
  }));
  const teamIdByHandle = new Map(
    Array.map(teams, ({ handle, teamId }) => [handle, teamId] as const),
  );

  yield* deleteMemoryBenchIndexDocuments(organizationId);
  yield* db.organization.upsert({
    where: { id: organizationId },
    create: { id: organizationId, name: SCRATCH_WORKSPACE_NAME },
    update: {},
  });
  yield* db.user.createMany({
    data: Array.map(people, ({ name, userId }) => ({
      id: userId,
      name,
      email: `${userId}@${SCRATCH_EMAIL_DOMAIN}`,
      emailVerified: true,
      firstName: name,
    })),
    skipDuplicates: true,
  });
  yield* db.member.createMany({
    data: Array.map(people, ({ memberId, userId }) => ({
      id: memberId,
      organizationId,
      userId,
      role: SCRATCH_MEMBER_ROLE,
    })),
    skipDuplicates: true,
  });
  yield* db.actor.createMany({
    data: Array.map(people, ({ memberId }) => ({ id: memberId, kind: "member", memberId })),
    skipDuplicates: true,
  });
  yield* db.team.createMany({
    data: Array.map(teams, ({ handle, name, teamId }) => ({
      id: teamId,
      orgId: organizationId,
      name,
      emoji: SCRATCH_TEAM_EMOJI,
      slug: handle,
    })),
    skipDuplicates: true,
  });
  yield* ensureTeamHeadMany(Array.map(teams, ({ teamId }) => teamId));
  yield* db.teamMember.createMany({
    data: Array.flatMap(teams, ({ teamId }) =>
      Array.map(people, ({ memberId }) => ({
        id: scratchId(benchCase.caseId, `team-member:${teamId}:${memberId}`),
        teamId,
        memberId,
        role: SCRATCH_TEAM_ROLE,
      })),
    ),
    skipDuplicates: true,
  });
  const inserted = yield* insertMemoryBenchSessions({
    memberIdByHandle,
    organizationId,
    ownerMemberId: owner.memberId,
    scratchKey: benchCase.caseId,
    sessions: benchCase.sessions,
  });

  return {
    organizationId,
    subject: { memberId: owner.memberId, orgId: organizationId, userId: owner.userId },
    memberIdByHandle,
    userIdByHandle,
    teamIdByHandle,
    sessionConversationIds: inserted.sessionConversationIds,
    turnMessageIds: inserted.turnMessageIds,
  } satisfies MemoryBenchScratch;
});
