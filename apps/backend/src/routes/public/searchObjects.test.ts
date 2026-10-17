import type { TeamVisibility } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { recordAppCircleInvitations } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import {
  KnowledgeTestLayer,
  makeKnowledgeHandler,
  seedKnowledgeApp,
} from "#public/apps/knowledgeTestSupport";

const TICKET = {
  kind: "ticket",
  externalId: "T-42",
  title: "Ticket 42",
  url: "https://tracker.example.com/tickets/42",
  subtitle: "Billing",
  body: "Move invoices to the new ledger.",
  updatedAt: "2026-10-05T09:00:00.000Z",
  visibility: { circleIds: [ALL_HANDS_TEAM_ID] },
};

const syncedObjectIds = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map(
    Array.filterMap(({ jobId, payload }) =>
      jobId === "sync-app-object-to-meilisearch"
        ? Option.some((payload as { readonly objectId: string }).objectId)
        : Option.none(),
    ),
  ),
);

const inviteToAllHands = (installId: string) =>
  recordAppCircleInvitations([{ installId, circleId: ALL_HANDS_TEAM_ID }]);

interface SeedCircleOptions {
  readonly visibility: TeamVisibility;
  readonly external?: boolean;
}

const seedCircle = Effect.fn("test.searchObjects.seedCircle")(function* ({
  visibility,
  external = false,
}: SeedCircleOptions) {
  const db = yield* PrismaService;

  const id = createId();
  const createdAt = new Date();

  yield* db.team.create({
    data: {
      id,
      name: `Circle ${id}`,
      emoji: "🚀",
      slug: `circle-${id}`,
      orgId: REINTERSECT_ORG_ID,
      visibility,
      external,
      createdAt,
      head: { create: { createdAt } },
    },
  });

  return id;
});

describe("app search objects API", () => {
  it.scopedLive("stores a searchable object for its circles and queues the index sync", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const send = yield* makeKnowledgeHandler;
      const { principal, token } = yield* seedKnowledgeApp({ scopes: ["search:write"] });

      yield* inviteToAllHands(principal.installId);

      const created = yield* send("PUT", "/v0/search/objects", token, TICKET);
      const stored = yield* db.appSearchObject.findUniqueOrThrow({
        where: {
          installId_kind_externalId: {
            installId: principal.installId,
            kind: "ticket",
            externalId: "T-42",
          },
        },
      });

      expect(created).toStrictEqual({
        status: 200,
        body: {
          kind: "ticket",
          externalId: "T-42",
          title: "Ticket 42",
          url: "https://tracker.example.com/tickets/42",
          subtitle: "Billing",
          updatedAt: "2026-10-05T09:00:00.000Z",
          visibility: { circleIds: [ALL_HANDS_TEAM_ID] },
          applied: true,
        },
      });
      expect(stored).toMatchObject({
        body: "Move invoices to the new ledger.",
        visibility: "Circles",
        circleIds: [ALL_HANDS_TEAM_ID],
      });
      expect(yield* syncedObjectIds).toStrictEqual([stored.id]);
    }).pipe(Effect.provide(KnowledgeTestLayer)),
  );

  it.scopedLive("keeps the newer copy when an older update arrives late", () =>
    Effect.gen(function* () {
      const send = yield* makeKnowledgeHandler;
      const { principal, token } = yield* seedKnowledgeApp({ scopes: ["search:write"] });

      yield* inviteToAllHands(principal.installId);
      yield* send("PUT", "/v0/search/objects", token, { ...TICKET, visibility: "workspace" });

      const renamed = yield* send("PUT", "/v0/search/objects", token, {
        ...TICKET,
        title: "Ticket 42, renamed",
        updatedAt: "2026-10-05T10:00:00.000Z",
        visibility: "workspace",
      });
      const stale = yield* send("PUT", "/v0/search/objects", token, {
        ...TICKET,
        title: "Ticket 42, stale",
        updatedAt: "2026-10-05T08:00:00.000Z",
      });

      expect(renamed.body).toMatchObject({ applied: true, visibility: "workspace" });
      expect(stale.body).toMatchObject({
        applied: false,
        title: "Ticket 42, renamed",
        visibility: "workspace",
      });
      expect(yield* syncedObjectIds).toHaveLength(2);
    }).pipe(Effect.provide(KnowledgeTestLayer)),
  );

  it.scopedLive(
    "rejects missing scopes, undeclared or unsearchable kinds and foreign circles",
    () =>
      Effect.gen(function* () {
        const send = yield* makeKnowledgeHandler;
        const unscoped = yield* seedKnowledgeApp({ scopes: ["memories:write"] });

        const missingScope = yield* send("PUT", "/v0/search/objects", unscoped.token, TICKET);
        const { principal, token } = yield* seedKnowledgeApp({
          scopes: ["search:write"],
          slug: "acme-search",
        });

        yield* inviteToAllHands(principal.installId);

        const unknownKind = yield* send("PUT", "/v0/search/objects", token, {
          ...TICKET,
          kind: "incident",
        });
        const unsearchable = yield* send("PUT", "/v0/search/objects", token, {
          ...TICKET,
          kind: "deployment",
        });
        const foreignCircle = yield* send("PUT", "/v0/search/objects", token, {
          ...TICKET,
          visibility: { circleIds: [ALL_HANDS_TEAM_ID, "team-elsewhere"] },
        });
        const longBody = yield* send("PUT", "/v0/search/objects", token, {
          ...TICKET,
          body: "x".repeat(8001),
        });
        const plainHttp = yield* send("PUT", "/v0/search/objects", token, {
          ...TICKET,
          url: "http://tracker.example.com/tickets/42",
        });

        expect(missingScope).toMatchObject({
          status: 403,
          body: { _tag: "ReintersectAppScopeMissingError", scope: "search:write" },
        });
        expect(unknownKind).toMatchObject({
          status: 422,
          body: { _tag: "ReintersectAppReferenceKindUnknownError", kind: "incident" },
        });
        expect(unsearchable).toMatchObject({
          status: 422,
          body: { _tag: "ReintersectAppReferenceKindNotSearchableError", kind: "deployment" },
        });
        expect(foreignCircle).toMatchObject({
          status: 404,
          body: { _tag: "ReintersectAppCircleNotFoundError", circleIds: ["team-elsewhere"] },
        });
        expect(longBody.status).toBe(400);
        expect(plainHttp.status).toBe(400);
        expect(yield* syncedObjectIds).toStrictEqual([]);
      }).pipe(Effect.provide(KnowledgeTestLayer)),
  );

  it.scopedLive(
    "removes the install's object, answers a repeat delete the same way, and queues the index removal",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const send = yield* makeKnowledgeHandler;
        const { principal, token } = yield* seedKnowledgeApp({ scopes: ["search:write"] });

        yield* inviteToAllHands(principal.installId);
        yield* send("PUT", "/v0/search/objects", token, TICKET);

        const [objectId] = yield* syncedObjectIds;
        const removed = yield* send("DELETE", "/v0/search/objects/ticket/T-42", token);
        const again = yield* send("DELETE", "/v0/search/objects/ticket/T-42", token);

        expect(removed.status).toBe(204);
        expect(again.status).toBe(204);
        expect(yield* db.appSearchObject.count({})).toBe(0);
        expect(yield* syncedObjectIds).toStrictEqual([objectId, objectId]);
      }).pipe(Effect.provide(KnowledgeTestLayer)),
  );

  it.scopedLive("accepts only circles the app reaches", () =>
    Effect.gen(function* () {
      const send = yield* makeKnowledgeHandler;
      const { principal, token } = yield* seedKnowledgeApp({ scopes: ["search:write"] });
      const publicCircle = yield* seedCircle({ visibility: "public" });
      const privateCircle = yield* seedCircle({ visibility: "private" });
      const connectCircle = yield* seedCircle({ visibility: "public", external: true });

      const write = (circleIds: ReadonlyArray<string>) =>
        send("PUT", "/v0/search/objects", token, { ...TICKET, visibility: { circleIds } });

      const uninvited = yield* write([publicCircle, privateCircle]);
      const connect = yield* write([connectCircle]);

      yield* recordAppCircleInvitations([
        { installId: principal.installId, circleId: privateCircle },
        { installId: principal.installId, circleId: connectCircle },
      ]);

      const invited = yield* write([publicCircle, privateCircle]);
      const invitedConnect = yield* write([connectCircle]);

      expect(uninvited).toMatchObject({
        status: 404,
        body: { _tag: "ReintersectAppCircleNotFoundError", circleIds: [privateCircle] },
      });
      expect(connect).toMatchObject({ status: 404, body: { circleIds: [connectCircle] } });
      expect(invited).toMatchObject({
        status: 200,
        body: { visibility: { circleIds: [publicCircle, privateCircle] } },
      });
      expect(invitedConnect).toMatchObject({ status: 404, body: { circleIds: [connectCircle] } });
    }).pipe(Effect.provide(KnowledgeTestLayer)),
  );
});
