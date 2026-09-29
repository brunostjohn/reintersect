import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { ConnectorResources, CurrentUser } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Ref } from "effect";
import { SearchSyncScheduler } from "#services/searchSync";
import { CircleAgentWriteLedger } from "./ledgerTypes";
import { PinToCircleLive, pinToCircleOffered } from "./pinToCircle";
import { CircleAgentToolTurn } from "./toolkitTypes";
import { circleAgentSourceKey, claimTurn, listActions } from "./turnState";
import { makeCircleAgentWriteLedger } from "./writeLedger";

const TEST_TIMEOUT = { timeout: 30_000 };

const RUNBOOK_URL = "https://example.com/runbook";

const EXTERNAL_REF = "web:example.com/runbook";

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const FABIA = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

type Caller = typeof BRUNO;

const TestLayer = createAllDbsLayer({ seed: true });

const connectorResources = Layer.effect(
  ConnectorResources,
  Effect.map(
    PrismaService,
    (db): typeof ConnectorResources.Service =>
      ({
        resolveExternalReference: () =>
          Effect.succeed({ details: {}, target: { url: RUNBOOK_URL } }),
        writeConnectorResourceSnapshot: () =>
          db.connectorResource
            .create({
              data: {
                organizationId: REINTERSECT_ORG_ID,
                provider: "Web",
                externalRef: EXTERNAL_REF,
                url: RUNBOOK_URL,
                title: "Runbook",
                description: "",
                details: {},
              },
            })
            .pipe(Effect.as({ externalRef: EXTERNAL_REF })),
      }) as never,
  ),
);

const pinServices = Effect.fn("test.pinServices")(function* (caller: Caller) {
  const syncs = yield* Ref.make<ReadonlyArray<string>>([]);
  const turn = yield* claimTurn({
    sourceKey: circleAgentSourceKey({ kind: "reply", replyId: `reply-${caller.memberId}` }),
    organizationId: REINTERSECT_ORG_ID,
    postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
    sourceReplyId: `reply-${caller.memberId}`,
    threadRootId: null,
    triggeredByMemberId: caller.memberId,
    trigger: "explicit",
  });
  const ledger = yield* makeCircleAgentWriteLedger(turn.id);
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, caller),
    Layer.succeed(CircleAgentWriteLedger, ledger),
    Layer.succeed(CircleAgentToolTurn, {
      turnId: turn.id,
      organizationId: REINTERSECT_ORG_ID,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      circleId: ALL_HANDS_TEAM_ID,
      threadRootId: null,
      promiseReplyId: "agent-reply",
      timeZone: null,
    }),
    Layer.succeed(SearchSyncScheduler, {
      scheduleLinkSync: ({ externalRef }: { readonly externalRef: string }) =>
        Ref.update(syncs, Array.append(externalRef)),
    } as never),
  );

  return { turn, layer, syncs };
});

describe("PinToCircle", () => {
  it.effect(
    "pins the link at the end of the circle's bookmarks and ledgers it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const { turn, layer, syncs } = yield* pinServices(BRUNO);
        const result = yield* PinToCircleLive({ name: "Rollback runbook", url: RUNBOOK_URL }).pipe(
          Effect.provide(Layer.merge(layer, connectorResources)),
        );
        const bookmarks = yield* db.teamBookmark.findMany({
          where: { teamId: ALL_HANDS_TEAM_ID, parentId: null },
          orderBy: { position: "asc" },
        });
        const occurrence = yield* db.referenceOccurrence.findFirst({
          where: { sourceKind: "bookmark", sourceId: result.bookmarkId },
        });
        const captured = Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "circle_bookmark_added",
        );

        expect(result.pinned).toBe(true);
        expect(bookmarks.at(-1)).toMatchObject({
          id: result.bookmarkId,
          kind: "link",
          name: "Rollback runbook",
          href: RUNBOOK_URL,
          emoji: null,
          addedByMemberId: BRUNO_MEMBER_ID,
        });
        expect(occurrence).toMatchObject({ externalRef: EXTERNAL_REF, form: "bookmark" });
        expect(yield* Ref.get(syncs)).toEqual([EXTERNAL_REF]);
        expect(captured).toMatchObject([
          { properties: { bookmark_id: result.bookmarkId, origin: "circle_agent" } },
        ]);
        expect(yield* listActions(turn.id)).toMatchObject([
          {
            kind: "bookmark",
            status: "succeeded",
            targetUrl: Option.some(RUNBOOK_URL),
            targetRef: Option.some("Rollback runbook"),
          },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a second pin in the same turn without writing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { layer } = yield* pinServices(BRUNO);
        const pin = (name: string) =>
          PinToCircleLive({ name, url: "https://example.com/other" }).pipe(
            Effect.provide(Layer.merge(layer, connectorResources)),
          );

        yield* pin("First");
        const refused = yield* Effect.flip(pin("Second"));
        const named = yield* db.teamBookmark.count({ where: { name: "Second" } });

        expect(refused).toMatchObject({ _tag: "ToolExecutionFailedError" });
        expect(refused.message).toContain("one link per turn");
        expect(named).toBe(0);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "records a failed pin when the asker cannot manage the circle's bookmarks",
    () =>
      Effect.gen(function* () {
        const { turn, layer } = yield* pinServices(FABIA);

        const exit = yield* PinToCircleLive({ name: "Runbook", url: RUNBOOK_URL }).pipe(
          Effect.provide(Layer.merge(layer, connectorResources)),
          Effect.exit,
        );

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* listActions(turn.id)).toMatchObject([
          { kind: "bookmark", status: "failed", targetUrl: Option.none() },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});

describe("pinToCircleOffered", () => {
  it("offers pinning only to circle owners and admins outside a check back", () => {
    expect(pinToCircleOffered({ mode: "explicit", pin: true })).toBe(true);
    expect(pinToCircleOffered({ mode: "implicit", pin: true })).toBe(true);
    expect(pinToCircleOffered({ mode: "explicit", pin: false })).toBe(false);
    expect(pinToCircleOffered({ mode: "checkBack", pin: true })).toBe(false);
  });
});
