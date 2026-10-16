import type { IntegrationReferenceAccess } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { TestLayer as BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  AppReferences,
  ConnectorResources,
  GithubReferences,
  GranolaReferences,
  INTEGRATION_REFERENCE_ACCESS_TTL,
  LinearIssues,
} from "@reintersect/effect/services";
import { ReferenceProvidersTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Duration, Effect, Layer, Ref, TestClock } from "effect";
import { resolveAndPersist } from "./integrationsReferences";

const TARGET = {
  provider: "integration",
  appId: "app_deploys",
  kind: "deployment",
  externalId: "dpl_1",
  identifier: "app_deploys:deployment:dpl_1",
  url: "https://deploys.example.com/acme/dpl_1",
} as const;

const EXTERNAL_REF = `integration:${TARGET.identifier}`;

const GRANTED = {
  ...TARGET,
  title: "web: dpl_1",
  description: "Deployment dpl_1 is building.",
  access: "granted",
  summary: "Deployment dpl_1 is building.",
  visibility: "restricted",
  status: { state: "running", label: "Building" },
} as const;

const ANSWERS: Readonly<Record<string, IntegrationReferenceAccess>> = {
  [BRUNO_MEMBER_ID]: "granted",
  [FABIA_MEMBER_ID]: "forbidden",
  [AUSTIN_MEMBER_ID]: "unauthorized",
};

const session = (memberId: string, userId: string) => ({
  memberId,
  userId,
  orgId: REINTERSECT_ORG_ID,
});

const BRUNO = session(BRUNO_MEMBER_ID, BRUNO_USER_ID);

const FABIA = session(FABIA_MEMBER_ID, FABIA_USER_ID);

const AUSTIN = session(AUSTIN_MEMBER_ID, AUSTIN_USER_ID);

class ResolveLog extends Effect.Service<ResolveLog>()("test/ResolveLog", {
  effect: Effect.map(Ref.make<ReadonlyArray<string>>([]), (calls) => ({ calls })),
}) {}

const FakeAppReferences = Layer.effect(
  AppReferences,
  Effect.map(ResolveLog, ({ calls }) =>
    AppReferences.make({
      resolveUrls: () => Effect.die("unused"),
      search: () => Effect.die("unused"),
      resolveTarget: ({ memberId }) => {
        const access = ANSWERS[memberId ?? ""] ?? "forbidden";

        return Ref.update(calls, (all) => [...all, memberId ?? "nobody"]).pipe(
          Effect.as(
            access === "granted"
              ? { details: GRANTED, target: TARGET }
              : { details: { ...TARGET, title: "", description: null, access }, target: TARGET },
          ),
        );
      },
    }),
  ),
);

const dbLayer = createAllDbsLayer({ seed: true });

const providers = Layer.mergeAll(
  dbLayer,
  Layer.succeed(GithubReferences, {} as never),
  Layer.succeed(GranolaReferences, {} as never),
  Layer.succeed(LinearIssues, {} as never),
  ReferenceProvidersTestLayer,
  FakeAppReferences,
);

const TestLayer = Layer.mergeAll(
  dbLayer,
  BackgroundJobsTestLayer,
  ConnectorResources.Default.pipe(Layer.provide(providers)),
).pipe(Layer.provideMerge(ResolveLog.Default));

const view = (viewer: typeof BRUNO) =>
  resolveAndPersist({ session: viewer, target: TARGET, trigger: "viewer" });

const accessOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectorResourceMemberAccess.findFirst({
      where: { memberId, connectorResource: { externalRef: EXTERNAL_REF } },
      select: { granted: true },
    }),
  );

const stored = Effect.flatMap(PrismaService, (db) =>
  db.connectorResource.findUniqueOrThrow({
    where: {
      organizationId_externalRef: { organizationId: REINTERSECT_ORG_ID, externalRef: EXTERNAL_REF },
    },
    select: { title: true, description: true, restricted: true },
  }),
);

describe("resolveAndPersist for app references", () => {
  it.effect(
    "records each member's own outcome and serves repeat views without calling the app",
    () =>
      Effect.gen(function* () {
        const { calls } = yield* ResolveLog;

        const first = yield* view(BRUNO);
        const withheld = yield* view(FABIA);
        const again = yield* view(FABIA);
        const brunoAgain = yield* view(BRUNO);

        expect(first.details).toMatchObject({ access: "granted", title: "web: dpl_1" });
        expect(withheld.details).toMatchObject({ access: "forbidden", title: "" });
        expect(again.details).toMatchObject({ access: "forbidden", title: "" });
        expect(brunoAgain.details).toMatchObject({ access: "granted", title: "web: dpl_1" });
        expect(yield* Ref.get(calls)).toStrictEqual([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]);
        expect(yield* stored).toStrictEqual({
          title: "web: dpl_1",
          description: "Deployment dpl_1 is building.",
          restricted: true,
        });
        expect(yield* accessOf(BRUNO_MEMBER_ID)).toStrictEqual({ granted: true });
        expect(yield* accessOf(FABIA_MEMBER_ID)).toStrictEqual({ granted: false });
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps no cached outcome for a member who still has to connect the app",
    () =>
      Effect.gen(function* () {
        const { calls } = yield* ResolveLog;

        yield* view(BRUNO);
        yield* view(AUSTIN);
        yield* view(AUSTIN);

        expect(yield* accessOf(AUSTIN_MEMBER_ID)).toBeNull();
        expect(yield* Ref.get(calls)).toStrictEqual([
          BRUNO_MEMBER_ID,
          AUSTIN_MEMBER_ID,
          AUSTIN_MEMBER_ID,
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "asks the app again once the member's cached outcome is stale",
    () =>
      Effect.gen(function* () {
        const { calls } = yield* ResolveLog;

        yield* view(BRUNO);
        yield* view(FABIA);
        yield* TestClock.adjust(
          Duration.sum(INTEGRATION_REFERENCE_ACCESS_TTL, Duration.seconds(1)),
        );
        yield* view(FABIA);

        expect(yield* Ref.get(calls)).toStrictEqual([
          BRUNO_MEMBER_ID,
          FABIA_MEMBER_ID,
          FABIA_MEMBER_ID,
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});
