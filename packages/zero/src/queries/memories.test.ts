import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_MEMORY_PROFILE_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_PROFILE_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_PROFILE_ID,
  SANDBOX_ORG_ID,
  SUPERSEDING_MEMORY_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
import { memoryQueries } from "#queries/memories";

const profile = (
  ctx: typeof BRUNO_CTX,
  args: { readonly scopeKind: "member" | "circle" | "workspace"; readonly teamId?: string },
) => runZQL(memoryQueries.profile.fn({ args, ctx }));

describe("memories.profile", () => {
  it.effect(
    "serves the caller's own member profile and nobody else's",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const owner = yield* profile(BRUNO_CTX, { scopeKind: "member" });
        const other = yield* profile(AUSTIN_CTX, { scopeKind: "member" });

        expect(owner?.id).toBe(BRUNO_MEMORY_PROFILE_ID);
        expect(owner?.summary).toContain("Bruno");
        expect(typeof owner?.summarizedAt).toBe("number");
        expect(other).toBeUndefined();

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* profile(BRUNO_CTX, { scopeKind: "member" })).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves a circle profile to every circle member and stops when the membership is disabled",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const forCircle = (ctx: typeof BRUNO_CTX) =>
          profile(ctx, { scopeKind: "circle", teamId: ALL_HANDS_TEAM_ID });

        expect((yield* forCircle(FABIA_CTX))?.id).toBe(ALL_HANDS_MEMORY_PROFILE_ID);
        expect(yield* profile(FABIA_CTX, { scopeKind: "circle" })).toBeUndefined();

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        expect(yield* forCircle(FABIA_CTX)).toBeUndefined();
        expect((yield* forCircle(BRUNO_CTX))?.id).toBe(ALL_HANDS_MEMORY_PROFILE_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves the workspace profile to every active member",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const forWorkspace = (ctx: typeof BRUNO_CTX) => profile(ctx, { scopeKind: "workspace" });

        expect((yield* forWorkspace(BRUNO_CTX))?.id).toBe(REINTERSECT_WORKSPACE_MEMORY_PROFILE_ID);
        expect((yield* forWorkspace(FABIA_CTX))?.id).toBe(REINTERSECT_WORKSPACE_MEMORY_PROFILE_ID);

        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* forWorkspace(FABIA_CTX)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "still returns a profile row whose summary is empty",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemoryScopeProfile.update({
          where: { id: BRUNO_MEMORY_PROFILE_ID },
          data: { summary: "", summarizedAt: null },
        });

        const owner = yield* profile(BRUNO_CTX, { scopeKind: "member" });

        expect(owner?.id).toBe(BRUNO_MEMORY_PROFILE_ID);
        expect(owner?.summary).toBe("");
        expect(owner?.summarizedAt ?? null).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const LAST_LOOK_MS = Date.UTC(2026, 6, 1);
const HOUR_MS = 60 * 60 * 1000;

interface CircleMemorySeed {
  readonly id: string;
  readonly kind: "decision" | "profile" | "work_state" | "commitment" | "knowledge";
  readonly text: string;
  readonly createdAt: number;
  readonly salience?: "core" | "useful";
  readonly supersededAt?: number;
  readonly forgottenAt?: number;
}

const circleMemory = (seed: CircleMemorySeed) => ({
  id: seed.id,
  organizationId: REINTERSECT_ORG_ID,
  scopeKind: "circle" as const,
  scopeKey: `circle:${FABIA_TEAM_ID}`,
  teamId: FABIA_TEAM_ID,
  kind: seed.kind,
  text: seed.text,
  contentHash: seed.id,
  salience: seed.salience ?? "useful",
  supersededAt: seed.supersededAt === undefined ? null : new Date(seed.supersededAt),
  forgottenAt: seed.forgottenAt === undefined ? null : new Date(seed.forgottenAt),
  createdAt: new Date(seed.createdAt),
  updatedAt: new Date(seed.createdAt),
});

const circleCore = (ctx: typeof BRUNO_CTX, teamId: string) =>
  runZQL(memoryQueries.circleCore.fn({ args: { teamId }, ctx }));

const sinceLastLook = (ctx: typeof BRUNO_CTX, teamId: string) =>
  runZQL(memoryQueries.sinceLastLook.fn({ args: { afterMs: LAST_LOOK_MS, teamId }, ctx }));

describe("memories.circleCore and memories.sinceLastLook", () => {
  it.effect(
    "serve a circle member the live memories newest first, only after the boundary for the catch-up",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.createMany({
          data: [
            circleMemory({
              id: "catchup-before",
              kind: "decision",
              text: "Decided before the last look",
              createdAt: LAST_LOOK_MS - HOUR_MS,
              salience: "core",
            }),
            circleMemory({
              id: "catchup-decision",
              kind: "decision",
              text: "Ship the settings rewrite before the mobile shell",
              createdAt: LAST_LOOK_MS + HOUR_MS,
            }),
            circleMemory({
              id: "catchup-commitment",
              kind: "commitment",
              text: "Fabia writes the launch notes by Friday",
              createdAt: LAST_LOOK_MS + 2 * HOUR_MS,
            }),
            circleMemory({
              id: "catchup-superseded",
              kind: "work_state",
              text: "Fabia is still scoping the launch notes",
              createdAt: LAST_LOOK_MS + 3 * HOUR_MS,
              supersededAt: LAST_LOOK_MS + 4 * HOUR_MS,
            }),
            circleMemory({
              id: "catchup-forgotten",
              kind: "profile",
              text: "The circle reviews on Mondays",
              createdAt: LAST_LOOK_MS + 3 * HOUR_MS,
              forgottenAt: LAST_LOOK_MS + 4 * HOUR_MS,
            }),
            circleMemory({
              id: "catchup-knowledge",
              kind: "knowledge",
              text: "The launch checklist lives in the handbook",
              createdAt: LAST_LOOK_MS + 5 * HOUR_MS,
            }),
          ],
        });

        yield* db.agentMemoryProvenance.create({
          data: {
            id: "catchup-provenance",
            memoryId: "catchup-decision",
            sourceKind: "post",
            sourceKey: `post:${FABIA_ONLY_MENTION_VISUAL_POST_ID}`,
            postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            observedAt: new Date(LAST_LOOK_MS + HOUR_MS),
          },
        });

        const recent = yield* sinceLastLook(FABIA_CTX, FABIA_TEAM_ID);
        const core = yield* circleCore(FABIA_CTX, FABIA_TEAM_ID);

        expect(recent.map((row) => row.id)).toEqual(["catchup-commitment", "catchup-decision"]);
        expect(recent[1]?.provenance?.postId).toBe(FABIA_ONLY_MENTION_VISUAL_POST_ID);
        expect(core.map((row) => row.id)).toEqual([
          "catchup-commitment",
          "catchup-decision",
          "catchup-before",
        ]);
        expect(core[2]?.salience).toBe("core");

        expect(yield* circleCore(BRUNO_CTX, FABIA_TEAM_ID)).toEqual([]);
        expect(yield* sinceLastLook(BRUNO_CTX, FABIA_TEAM_ID)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const FACT_BASE_MS = Date.UTC(2026, 7, 1);

type FactKind = "profile" | "preference" | "work_state" | "commitment" | "knowledge" | "personal";

interface MemberFactSeed {
  readonly id: string;
  readonly kind: FactKind;
  readonly memberId: string;
  readonly aboutMemberId: string;
  readonly createdAt: number;
}

interface CircleFactSeed {
  readonly id: string;
  readonly kind: FactKind | "decision";
  readonly createdAt: number;
}

const memberFact = (seed: MemberFactSeed) => ({
  id: seed.id,
  organizationId: REINTERSECT_ORG_ID,
  scopeKind: "member" as const,
  scopeKey: `member:${seed.memberId}`,
  memberId: seed.memberId,
  aboutMemberId: seed.aboutMemberId,
  kind: seed.kind,
  text: `Fact ${seed.id}`,
  contentHash: seed.id,
  createdAt: new Date(seed.createdAt),
  updatedAt: new Date(seed.createdAt),
});

const circleFact = (seed: CircleFactSeed) => ({
  id: seed.id,
  organizationId: REINTERSECT_ORG_ID,
  scopeKind: "circle" as const,
  scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
  teamId: ALL_HANDS_TEAM_ID,
  kind: seed.kind,
  text: `Fact ${seed.id}`,
  contentHash: seed.id,
  createdAt: new Date(seed.createdAt),
  updatedAt: new Date(seed.createdAt),
});

interface SharedFactSeed {
  readonly id: string;
  readonly kind: FactKind | "decision";
  readonly teamId?: string;
  readonly aboutMemberId?: string;
  readonly createdAt: number;
}

const sharedFact = (seed: SharedFactSeed) => ({
  id: seed.id,
  organizationId: REINTERSECT_ORG_ID,
  scopeKind: seed.teamId === undefined ? ("workspace" as const) : ("circle" as const),
  scopeKey: seed.teamId === undefined ? `workspace:${REINTERSECT_ORG_ID}` : `circle:${seed.teamId}`,
  teamId: seed.teamId,
  aboutMemberId: seed.aboutMemberId,
  kind: seed.kind,
  text: `Fact ${seed.id}`,
  contentHash: seed.id,
  createdAt: new Date(seed.createdAt),
  updatedAt: new Date(seed.createdAt),
});

const authoredBy = (memoryId: string, authorMemberId: string) => ({
  id: `${memoryId}-provenance`,
  memoryId,
  sourceKind: "post" as const,
  sourceKey: `post:${memoryId}`,
  authorMemberId,
  observedAt: new Date(FACT_BASE_MS),
  createdAt: new Date(FACT_BASE_MS),
});

const entityFacts = (
  ctx: typeof BRUNO_CTX,
  args: { readonly kind: "member" | "circle"; readonly id: string },
) => runZQL(memoryQueries.entityFacts.fn({ args, ctx }));

describe("memories.entityFacts", () => {
  it.effect(
    "serves the newest member-scope facts to their owner and to nobody else",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.createMany({
          data: [
            memberFact({
              id: "facts-commitment",
              kind: "commitment",
              memberId: BRUNO_MEMBER_ID,
              aboutMemberId: BRUNO_MEMBER_ID,
              createdAt: FACT_BASE_MS + HOUR_MS,
            }),
            memberFact({
              id: "facts-work-state",
              kind: "work_state",
              memberId: BRUNO_MEMBER_ID,
              aboutMemberId: BRUNO_MEMBER_ID,
              createdAt: FACT_BASE_MS + 2 * HOUR_MS,
            }),
            memberFact({
              id: "facts-preference",
              kind: "preference",
              memberId: BRUNO_MEMBER_ID,
              aboutMemberId: BRUNO_MEMBER_ID,
              createdAt: FACT_BASE_MS + 3 * HOUR_MS,
            }),
            memberFact({
              id: "facts-personal",
              kind: "personal",
              memberId: BRUNO_MEMBER_ID,
              aboutMemberId: BRUNO_MEMBER_ID,
              createdAt: FACT_BASE_MS + 4 * HOUR_MS,
            }),
            memberFact({
              id: "facts-austin-about-bruno",
              kind: "profile",
              memberId: AUSTIN_MEMBER_ID,
              aboutMemberId: BRUNO_MEMBER_ID,
              createdAt: FACT_BASE_MS + 5 * HOUR_MS,
            }),
          ],
        });

        const args = { kind: "member" as const, id: BRUNO_MEMBER_ID };

        const brunoIds = (yield* entityFacts(BRUNO_CTX, args)).map((row) => row.id);

        expect(brunoIds.slice(0, 3)).toEqual([
          "facts-preference",
          "facts-work-state",
          "facts-commitment",
        ]);
        expect(brunoIds).not.toContain("facts-personal");
        expect(brunoIds).not.toContain("facts-austin-about-bruno");
        expect((yield* entityFacts(AUSTIN_CTX, args)).map((row) => row.id)).toEqual([
          "facts-austin-about-bruno",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves another member's shared facts to everyone who can read them",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.createMany({
          data: [
            sharedFact({
              id: "facts-shared-circle",
              kind: "work_state",
              teamId: ALL_HANDS_TEAM_ID,
              createdAt: FACT_BASE_MS + HOUR_MS,
            }),
            sharedFact({
              id: "facts-shared-workspace",
              kind: "commitment",
              createdAt: FACT_BASE_MS + 2 * HOUR_MS,
            }),
            sharedFact({
              id: "facts-shared-hidden-circle",
              kind: "work_state",
              teamId: FABIA_TEAM_ID,
              createdAt: FACT_BASE_MS + 3 * HOUR_MS,
            }),
            sharedFact({
              id: "facts-shared-knowledge",
              kind: "knowledge",
              teamId: ALL_HANDS_TEAM_ID,
              createdAt: FACT_BASE_MS + 4 * HOUR_MS,
            }),
            memberFact({
              id: "facts-bruno-preference",
              kind: "preference",
              memberId: BRUNO_MEMBER_ID,
              aboutMemberId: BRUNO_MEMBER_ID,
              createdAt: FACT_BASE_MS + 5 * HOUR_MS,
            }),
          ],
        });

        yield* db.agentMemoryProvenance.createMany({
          data: [
            authoredBy("facts-shared-circle", BRUNO_MEMBER_ID),
            authoredBy("facts-shared-workspace", BRUNO_MEMBER_ID),
            authoredBy("facts-shared-hidden-circle", BRUNO_MEMBER_ID),
            authoredBy("facts-shared-knowledge", BRUNO_MEMBER_ID),
            authoredBy("facts-bruno-preference", BRUNO_MEMBER_ID),
          ],
        });

        const args = { kind: "member" as const, id: BRUNO_MEMBER_ID };

        expect((yield* entityFacts(AUSTIN_CTX, args)).map((row) => row.id)).toEqual([
          "facts-shared-workspace",
          "facts-shared-circle",
        ]);
        expect((yield* entityFacts(FABIA_CTX, args)).map((row) => row.id)).toEqual([
          "facts-shared-hidden-circle",
          "facts-shared-workspace",
          "facts-shared-circle",
        ]);
        expect((yield* entityFacts(BRUNO_CTX, args)).map((row) => row.id)).toEqual([
          "facts-bruno-preference",
          SUPERSEDING_MEMORY_ID,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves a shared memory whose subject is another member, only from a readable scope",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.createMany({
          data: [
            sharedFact({
              id: "subject-circle-knowledge",
              kind: "knowledge",
              teamId: ALL_HANDS_TEAM_ID,
              aboutMemberId: BRUNO_MEMBER_ID,
              createdAt: FACT_BASE_MS + HOUR_MS,
            }),
            sharedFact({
              id: "subject-hidden-circle",
              kind: "decision",
              teamId: FABIA_TEAM_ID,
              aboutMemberId: BRUNO_MEMBER_ID,
              createdAt: FACT_BASE_MS + 2 * HOUR_MS,
            }),
            sharedFact({
              id: "subject-workspace-decision",
              kind: "decision",
              aboutMemberId: BRUNO_MEMBER_ID,
              createdAt: FACT_BASE_MS + 3 * HOUR_MS,
            }),
            sharedFact({
              id: "authored-circle-work-state",
              kind: "work_state",
              teamId: ALL_HANDS_TEAM_ID,
              createdAt: FACT_BASE_MS + 4 * HOUR_MS,
            }),
            sharedFact({
              id: "authored-circle-knowledge",
              kind: "knowledge",
              teamId: ALL_HANDS_TEAM_ID,
              createdAt: FACT_BASE_MS + 5 * HOUR_MS,
            }),
          ],
        });

        yield* db.agentMemoryProvenance.createMany({
          data: [
            authoredBy("subject-circle-knowledge", FABIA_MEMBER_ID),
            authoredBy("subject-hidden-circle", FABIA_MEMBER_ID),
            authoredBy("subject-workspace-decision", FABIA_MEMBER_ID),
            authoredBy("authored-circle-work-state", BRUNO_MEMBER_ID),
            authoredBy("authored-circle-knowledge", BRUNO_MEMBER_ID),
          ],
        });

        const args = { kind: "member" as const, id: BRUNO_MEMBER_ID };

        expect((yield* entityFacts(AUSTIN_CTX, args)).map((row) => row.id)).toEqual([
          "authored-circle-work-state",
          "subject-workspace-decision",
          "subject-circle-knowledge",
        ]);
        expect((yield* entityFacts(FABIA_CTX, args)).map((row) => row.id)).toEqual([
          "authored-circle-work-state",
          "subject-workspace-decision",
          "subject-hidden-circle",
          "subject-circle-knowledge",
        ]);

        const ownIds = (yield* entityFacts(BRUNO_CTX, args)).map((row) => row.id);

        expect(ownIds).toEqual([SUPERSEDING_MEMORY_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a note left in a call off the cards of the people it names",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.createMany({
          data: [
            {
              ...sharedFact({
                id: "facts-call-note",
                kind: "work_state",
                teamId: ALL_HANDS_TEAM_ID,
                aboutMemberId: FABIA_MEMBER_ID,
                createdAt: FACT_BASE_MS + 2 * HOUR_MS,
              }),
              tag: "call_note",
            },
            sharedFact({
              id: "facts-fabia-work",
              kind: "work_state",
              teamId: ALL_HANDS_TEAM_ID,
              aboutMemberId: FABIA_MEMBER_ID,
              createdAt: FACT_BASE_MS + HOUR_MS,
            }),
          ],
        });

        yield* db.agentMemoryProvenance.createMany({
          data: [authoredBy("facts-call-note", BRUNO_MEMBER_ID)],
        });

        const idsFor = (ctx: typeof BRUNO_CTX, args: { kind: "member" | "circle"; id: string }) =>
          entityFacts(ctx, args).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

        const fabiaCard = yield* idsFor(AUSTIN_CTX, { kind: "member", id: FABIA_MEMBER_ID });
        const brunoCard = yield* idsFor(AUSTIN_CTX, { kind: "member", id: BRUNO_MEMBER_ID });
        const circleCard = yield* idsFor(AUSTIN_CTX, { kind: "circle", id: ALL_HANDS_TEAM_ID });

        expect(fabiaCard).toContain("facts-fabia-work");
        expect(fabiaCard).not.toContain("facts-call-note");
        expect(brunoCard).not.toContain("facts-call-note");
        expect(circleCard).toContain("facts-fabia-work");
        expect(circleCard).not.toContain("facts-call-note");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a counterpart promise off the card of the member who marked it sent",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.createMany({
          data: [
            {
              ...sharedFact({
                id: "facts-counterpart-promise",
                kind: "commitment",
                teamId: ALL_HANDS_TEAM_ID,
                createdAt: FACT_BASE_MS + 2 * HOUR_MS,
              }),
              tag: "counterpart_promise",
            },
            sharedFact({
              id: "facts-bruno-commitment",
              kind: "commitment",
              teamId: ALL_HANDS_TEAM_ID,
              createdAt: FACT_BASE_MS + HOUR_MS,
            }),
          ],
        });

        yield* db.agentMemoryProvenance.createMany({
          data: [
            authoredBy("facts-counterpart-promise", BRUNO_MEMBER_ID),
            authoredBy("facts-bruno-commitment", BRUNO_MEMBER_ID),
          ],
        });

        const brunoCard = yield* entityFacts(AUSTIN_CTX, {
          kind: "member",
          id: BRUNO_MEMBER_ID,
        }).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

        expect(brunoCard).toContain("facts-bruno-commitment");
        expect(brunoCard).not.toContain("facts-counterpart-promise");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves circle facts to circle members and stops once the caller leaves",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.createMany({
          data: [
            circleFact({
              id: "facts-circle-decision",
              kind: "decision",
              createdAt: FACT_BASE_MS + HOUR_MS,
            }),
            circleFact({
              id: "facts-circle-knowledge",
              kind: "knowledge",
              createdAt: FACT_BASE_MS + 2 * HOUR_MS,
            }),
            circleFact({
              id: "facts-circle-personal",
              kind: "personal",
              createdAt: FACT_BASE_MS + 3 * HOUR_MS,
            }),
            circleFact({
              id: "facts-circle-work-state",
              kind: "work_state",
              createdAt: FACT_BASE_MS + 4 * HOUR_MS,
            }),
          ],
        });

        const args = { kind: "circle" as const, id: ALL_HANDS_TEAM_ID };
        const visible = [
          "facts-circle-work-state",
          "facts-circle-knowledge",
          "facts-circle-decision",
        ];

        const fabiaIds = (yield* entityFacts(FABIA_CTX, args)).map((row) => row.id);

        expect(fabiaIds.slice(0, 3)).toEqual(visible);
        expect(fabiaIds).not.toContain("facts-circle-personal");

        yield* db.teamMember.deleteMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
        });

        expect(yield* entityFacts(FABIA_CTX, args)).toEqual([]);
        expect((yield* entityFacts(BRUNO_CTX, args)).map((row) => row.id).slice(0, 3)).toEqual(
          visible,
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const MINUTE_MS = 60_000;

const codingSessions = (ctx: typeof BRUNO_CTX) =>
  runZQL(memoryQueries.codingSessions.fn({ args: {}, ctx }));

describe("memories.codingSessions", () => {
  it.effect(
    "serves the caller's own workspace sessions newest first and stops for a deactivated member",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentCodingSession.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              memberId: BRUNO_MEMBER_ID,
              host: "claudeCode",
              hostSessionId: "mine-old",
              lastEventAt: new Date(Date.now() - 30 * MINUTE_MS),
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              memberId: BRUNO_MEMBER_ID,
              host: "claudeCode",
              hostSessionId: "mine-new",
              lastEventAt: new Date(Date.now() - MINUTE_MS),
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              memberId: AUSTIN_MEMBER_ID,
              host: "claudeCode",
              hostSessionId: "other-member",
              lastEventAt: new Date(Date.now() - 2 * MINUTE_MS),
            },
            {
              organizationId: SANDBOX_ORG_ID,
              memberId: BRUNO_MEMBER_ID,
              host: "claudeCode",
              hostSessionId: "other-workspace",
              lastEventAt: new Date(Date.now() - 2 * MINUTE_MS),
            },
          ],
        });

        expect(
          (yield* codingSessions(BRUNO_CTX)).map(({ hostSessionId }) => hostSessionId),
        ).toEqual(["mine-new", "mine-old"]);
        expect(
          (yield* codingSessions(AUSTIN_CTX)).map(({ hostSessionId }) => hostSessionId),
        ).toEqual(["other-member"]);

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* codingSessions(BRUNO_CTX)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
