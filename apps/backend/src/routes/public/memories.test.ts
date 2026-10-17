import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { recordAppCircleInvitations } from "@reintersect/effect/services";
import { Array, Effect } from "effect";
import {
  KnowledgeTestLayer,
  makeKnowledgeHandler,
  seedKnowledgeApp,
} from "#public/apps/knowledgeTestSupport";
import { APP_MEMORY_WRITES_PER_WINDOW } from "#public/apps/memories";

const MEMORY = {
  text: "The billing migration ships on Thursday.",
  circleId: ALL_HANDS_TEAM_ID,
  about: { memberId: FABIA_MEMBER_ID },
  source: { url: "https://tracker.example.com/tickets/42", title: "Ticket 42" },
};

const queuedMemories = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map(Array.filter(({ jobId }) => jobId === "record-app-memory")),
);

describe("app memories API", () => {
  it.scopedLive("accepts a memory and queues the write with its install and source", () =>
    Effect.gen(function* () {
      const send = yield* makeKnowledgeHandler;
      const { principal, token } = yield* seedKnowledgeApp({ scopes: ["memories:write"] });

      yield* recordAppCircleInvitations([
        { installId: principal.installId, circleId: ALL_HANDS_TEAM_ID },
      ]);

      const accepted = yield* send("POST", "/v0/memories", token, MEMORY);
      const [queued] = yield* queuedMemories;

      expect(accepted.status).toBe(202);
      expect(queued?.payload).toMatchObject({
        installId: principal.installId,
        text: MEMORY.text,
        circleId: ALL_HANDS_TEAM_ID,
        aboutMemberId: FABIA_MEMBER_ID,
        source: MEMORY.source,
      });
      expect(queued?.options).toMatchObject({ attempts: 3 });
    }).pipe(Effect.provide(KnowledgeTestLayer)),
  );

  it.scopedLive("rejects missing scopes, foreign circles and members, and long text", () =>
    Effect.gen(function* () {
      const send = yield* makeKnowledgeHandler;
      const unscoped = yield* seedKnowledgeApp({ scopes: ["search:write"] });
      const { token } = yield* seedKnowledgeApp({
        scopes: ["memories:write"],
        slug: "acme-memories",
      });

      const missingScope = yield* send("POST", "/v0/memories", unscoped.token, MEMORY);
      const foreignCircle = yield* send("POST", "/v0/memories", token, {
        text: MEMORY.text,
        circleId: "team-elsewhere",
      });
      const foreignMember = yield* send("POST", "/v0/memories", token, {
        text: MEMORY.text,
        about: { memberId: "member-elsewhere" },
      });
      const longText = yield* send("POST", "/v0/memories", token, { text: "x".repeat(601) });
      const blank = yield* send("POST", "/v0/memories", token, { text: "   " });

      expect(missingScope).toMatchObject({
        status: 403,
        body: { _tag: "ReintersectAppScopeMissingError", scope: "memories:write" },
      });
      expect(foreignCircle).toMatchObject({
        status: 404,
        body: { _tag: "ReintersectAppCircleNotFoundError", circleIds: ["team-elsewhere"] },
      });
      expect(foreignMember).toMatchObject({
        status: 404,
        body: { _tag: "ReintersectAppMemberNotFoundError", memberId: "member-elsewhere" },
      });
      expect(longText.status).toBe(400);
      expect(blank.status).toBe(400);
      expect(yield* queuedMemories).toStrictEqual([]);
    }).pipe(Effect.provide(KnowledgeTestLayer)),
  );

  it.scopedLive("refuses circles the app cannot reach, as if they did not exist", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const send = yield* makeKnowledgeHandler;

      const workspace = yield* seedKnowledgeApp({ scopes: ["memories:write"] });
      const dev = yield* seedKnowledgeApp({
        scopes: ["memories:write"],
        kind: "DevMember",
        slug: "dev-memories",
      });
      const createdAt = new Date();
      const connected = yield* db.team.create({
        data: {
          name: "Shared with Acme",
          slug: `shared-with-acme-${workspace.principal.installId}`,
          emoji: "🤝",
          orgId: REINTERSECT_ORG_ID,
          visibility: "public",
          external: true,
          createdAt,
          head: { create: { createdAt } },
        },
        select: { id: true },
      });
      const fabiasCircle = yield* db.team.create({
        data: {
          name: "Fabia's circle",
          slug: `fabias-circle-${dev.principal.installId}`,
          emoji: "🌱",
          orgId: REINTERSECT_ORG_ID,
          visibility: "public",
          createdAt,
          head: { create: { createdAt } },
          teamMembers: { create: { memberId: FABIA_MEMBER_ID, role: "owner" } },
        },
        select: { id: true },
      });

      yield* recordAppCircleInvitations([
        { installId: workspace.principal.installId, circleId: connected.id },
      ]);

      const uninvited = yield* send("POST", "/v0/memories", workspace.token, {
        text: MEMORY.text,
        circleId: ALL_HANDS_TEAM_ID,
      });
      const connect = yield* send("POST", "/v0/memories", workspace.token, {
        text: MEMORY.text,
        circleId: connected.id,
      });
      const outsideDeveloper = yield* send("POST", "/v0/memories", dev.token, {
        text: MEMORY.text,
        circleId: fabiasCircle.id,
      });
      const developers = yield* send("POST", "/v0/memories", dev.token, {
        text: MEMORY.text,
        circleId: ALL_HANDS_TEAM_ID,
      });

      expect(Array.map([uninvited, connect, outsideDeveloper], ({ body }) => body)).toMatchObject([
        { _tag: "ReintersectAppCircleNotFoundError", circleIds: [ALL_HANDS_TEAM_ID] },
        { _tag: "ReintersectAppCircleNotFoundError", circleIds: [connected.id] },
        { _tag: "ReintersectAppCircleNotFoundError", circleIds: [fabiasCircle.id] },
      ]);
      expect(Array.map([uninvited, connect, outsideDeveloper], ({ status }) => status)).toEqual([
        404, 404, 404,
      ]);
      expect(developers.status).toBe(202);
      expect(Array.map(yield* queuedMemories, ({ payload }) => payload)).toMatchObject([
        { installId: dev.principal.installId, circleId: ALL_HANDS_TEAM_ID },
      ]);
    }).pipe(Effect.provide(KnowledgeTestLayer)),
  );

  it.scopedLive("stops an install that writes too many memories", () =>
    Effect.gen(function* () {
      const send = yield* makeKnowledgeHandler;
      const { token } = yield* seedKnowledgeApp({ scopes: ["memories:write"] });

      const responses = yield* Effect.forEach(Array.range(0, APP_MEMORY_WRITES_PER_WINDOW), () =>
        send("POST", "/v0/memories", token, { text: MEMORY.text }),
      );

      expect(Array.map(responses, ({ status }) => status)).toStrictEqual([
        ...Array.replicate(202, APP_MEMORY_WRITES_PER_WINDOW),
        429,
      ]);
      expect(yield* queuedMemories).toHaveLength(APP_MEMORY_WRITES_PER_WINDOW);
    }).pipe(Effect.provide(KnowledgeTestLayer)),
  );
});
