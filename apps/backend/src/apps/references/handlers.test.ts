import type { IntegrationReferenceUrlOutcome } from "@reintersect/effect/services";
import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  AppReferences,
  IntegrationReferenceKindNotSearchableError,
  IntegrationReferenceSearchUnavailableError,
} from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { Array, Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { AppsDisabledError } from "#apps/registry/errors";
import { actingAs, MEMBER } from "#apps/registry/testFixtures";
import { AppReferenceKindNotSearchableError, AppReferenceSearchUnavailableError } from "./errors";
import { AppReferencesRPCLive } from "./handlers";
import { AppReferencesRPC } from "./rpc";
import { DEPLOY_URL, ReferencesTestLayer } from "./testFixtures";

const flagState = vi.hoisted(() => ({ enabled: true }));

vi.mock("#apps/registry/flag", () => ({
  integrationsEnabled: () => Effect.succeed(flagState.enabled),
}));

const APP_ID = "app_deploys";

const ENTRY = {
  appId: APP_ID,
  installId: "install_1",
  installKind: "Workspace" as const,
  kind: "deployment",
  patternId: "deployment",
  compiled: {} as never,
  precedence: 0,
};

const TARGET = {
  provider: "integration" as const,
  appId: APP_ID,
  kind: "deployment",
  externalId: "dpl_1",
  identifier: `${APP_ID}:deployment:dpl_1`,
  url: DEPLOY_URL,
};

const DETAILS = {
  ...TARGET,
  title: "Deploy dpl_1",
  description: "Ready in production",
  access: "granted" as const,
  summary: "Ready in production",
  status: { state: "success" as const, label: "Ready" },
};

const OUTCOMES: IntegrationReferenceUrlOutcome[] = [
  {
    _tag: "Resolved",
    url: DEPLOY_URL,
    reference: { details: DETAILS, target: TARGET, installKind: "Workspace", hasBlock: false },
  },
  {
    _tag: "Withheld",
    url: "https://deploys.example.com/acme/dpl_2",
    match: { entry: ENTRY, url: "https://deploys.example.com/acme/dpl_2", params: {} },
    access: "forbidden",
  },
  {
    _tag: "Failed",
    url: "https://deploys.example.com/acme/dpl_3",
    match: { entry: ENTRY, url: "https://deploys.example.com/acme/dpl_3", params: {} },
    reason: "timeout",
  },
  { _tag: "Unmatched", url: "https://example.com/a" },
];

interface FakeReferencesOptions {
  readonly answerSearch?: AppReferences["search"];
  readonly outcomes?: ReadonlyArray<IntegrationReferenceUrlOutcome>;
}

const fakeReferences = ({ answerSearch, outcomes = OUTCOMES }: FakeReferencesOptions = {}) =>
  Layer.succeed(
    AppReferences,
    AppReferences.make({
      resolveUrls: () => Effect.succeed(Array.copy(outcomes)),
      resolveTarget: () => Effect.die("unused"),
      search: answerSearch ?? (() => Effect.succeed([{ url: DEPLOY_URL, title: "Deploy dpl_1" }])),
    }),
  );

const resolve = AppReferencesRPC.accessHandler("ResolveIntegrationReferences").pipe(
  Effect.provide(AppReferencesRPCLive),
);

const preview = AppReferencesRPC.accessHandler("PreviewIntegrationReferences").pipe(
  Effect.provide(AppReferencesRPCLive),
);

const search = AppReferencesRPC.accessHandler("SearchIntegrationReferences").pipe(
  Effect.provide(AppReferencesRPCLive),
);

const testLayer = (options: FakeReferencesOptions = {}) =>
  Layer.mergeAll(ReferencesTestLayer, fakeReferences(options), actingAs(MEMBER));

const WITHHELD_URL = "https://deploys.example.com/acme/dpl_2";

const seedGrantedWithheldObject = Effect.gen(function* () {
  const db = yield* PrismaService;

  const resource = yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Integration",
      externalRef: `integration:${APP_ID}:deployment:dpl_2`,
      url: WITHHELD_URL,
      title: "Deploy dpl_2",
      description: "Ready",
      details: { _tag: "integration", version: 3, access: "granted" },
      restricted: true,
    },
    select: { id: true },
  });

  yield* db.connectorResourceMemberAccess.create({
    data: {
      connectorResourceId: resource.id,
      memberId: MEMBER.memberId,
      granted: true,
      checkedAt: new Date("2026-10-01T00:00:00.000Z"),
    },
  });

  return resource.id;
});

const accessRows = (connectorResourceId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectorResourceMemberAccess.findMany({
      where: { connectorResourceId },
      select: { memberId: true, granted: true },
    }),
  );

const withheldOutcome = (access: "forbidden" | "unauthorized"): IntegrationReferenceUrlOutcome => ({
  _tag: "Withheld",
  url: WITHHELD_URL,
  match: { entry: ENTRY, url: WITHHELD_URL, params: {} },
  access,
});

describe("AppReferencesRPC ResolveIntegrationReferences", () => {
  it.effect("stores resolved references, reports every URL and captures the outcome", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      flagState.enabled = true;

      const handler = yield* resolve;
      const results = yield* handler(
        { urls: Array.map(OUTCOMES, ({ url }) => url), source: "paste" },
        Headers.empty,
      );
      const stored = yield* db.connectorResource.findMany({
        where: { organizationId: REINTERSECT_ORG_ID, provider: "Integration" },
        select: { externalRef: true, title: true, description: true, state: true },
      });
      const events = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "integration_reference_resolved",
      );

      expect(results).toStrictEqual([
        { _tag: "Resolved", url: DEPLOY_URL, details: DETAILS },
        {
          _tag: "Withheld",
          url: "https://deploys.example.com/acme/dpl_2",
          appId: APP_ID,
          kind: "deployment",
          access: "forbidden",
        },
        {
          _tag: "Failed",
          url: "https://deploys.example.com/acme/dpl_3",
          appId: APP_ID,
          kind: "deployment",
        },
        { _tag: "Unmatched", url: "https://example.com/a" },
      ]);
      expect(stored).toStrictEqual([
        {
          externalRef: `integration:${TARGET.identifier}`,
          title: "Deploy dpl_1",
          description: "Ready in production",
          state: "Ready",
        },
      ]);
      const captured = (access: string) =>
        expect.objectContaining({
          distinctId: MEMBER.userId,
          properties: expect.objectContaining({
            app_id: APP_ID,
            reference_kind: "deployment",
            access,
            has_block: false,
            install_kind: "workspace",
            source: "paste",
          }),
        });

      expect(events).toHaveLength(2);
      expect(events).toContainEqual(captured("granted"));
      expect(events).toContainEqual(captured("forbidden"));
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("still stores the reference when analytics capture fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      flagState.enabled = true;

      yield* posthog.failCaptures;

      const handler = yield* resolve;
      const results = yield* handler({ urls: [DEPLOY_URL], source: "paste" }, Headers.empty);

      expect(results[0]).toMatchObject({ _tag: "Resolved" });
      expect(yield* db.connectorResource.count({ where: { provider: "Integration" } })).toBe(1);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("remembers that the pasting member's own resolve was granted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      flagState.enabled = true;

      const handler = yield* resolve;

      yield* handler({ urls: [DEPLOY_URL], source: "paste" }, Headers.empty);

      expect(
        yield* db.connectorResourceMemberAccess.findMany({
          where: { connectorResource: { externalRef: `integration:${TARGET.identifier}` } },
          select: { memberId: true, granted: true },
        }),
      ).toStrictEqual([{ memberId: MEMBER.memberId, granted: true }]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("records a forbidden paste as the member's access to the stored object", () =>
    Effect.gen(function* () {
      flagState.enabled = true;

      const resourceId = yield* seedGrantedWithheldObject;
      const handler = yield* resolve;

      yield* handler({ urls: [WITHHELD_URL], source: "paste" }, Headers.empty);

      expect(yield* accessRows(resourceId)).toStrictEqual([
        { memberId: MEMBER.memberId, granted: false },
      ]);
    }).pipe(Effect.provide(testLayer({ outcomes: [withheldOutcome("forbidden")] }))),
  );

  it.effect("forgets the member's access when the app answers unauthorized", () =>
    Effect.gen(function* () {
      flagState.enabled = true;

      const resourceId = yield* seedGrantedWithheldObject;
      const handler = yield* resolve;

      yield* handler({ urls: [WITHHELD_URL], source: "paste" }, Headers.empty);

      expect(yield* accessRows(resourceId)).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer({ outcomes: [withheldOutcome("unauthorized")] }))),
  );

  it.effect("captures the slash search pick as the source of its resolve", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      flagState.enabled = true;

      const handler = yield* resolve;

      yield* handler({ urls: [DEPLOY_URL], source: "search" }, Headers.empty);

      const sources = Array.filterMap(yield* posthog.getCapturedEvents, ({ event, properties }) =>
        event === "integration_reference_resolved"
          ? Option.some(properties?.source)
          : Option.none(),
      );

      expect(sources).toStrictEqual(["search", "search"]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("refuses workspaces without the integrations flag", () =>
    Effect.gen(function* () {
      flagState.enabled = false;

      const handler = yield* resolve;
      const exit = yield* handler({ urls: [DEPLOY_URL], source: "paste" }, Headers.empty).pipe(
        Effect.exit,
      );

      expect(exit).toStrictEqual(Exit.fail(new AppsDisabledError()));
    }).pipe(Effect.provide(testLayer())),
  );
});

describe("AppReferencesRPC PreviewIntegrationReferences", () => {
  it.effect("reports every URL without storing, recording access or capturing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      flagState.enabled = true;

      const handler = yield* preview;
      const results = yield* handler(
        { urls: Array.map(OUTCOMES, ({ url }) => url) },
        Headers.empty,
      );

      expect(Array.map(results, ({ _tag }) => _tag)).toStrictEqual([
        "Resolved",
        "Withheld",
        "Failed",
        "Unmatched",
      ]);
      expect(results[0]).toStrictEqual({ _tag: "Resolved", url: DEPLOY_URL, details: DETAILS });
      expect(yield* db.connectorResource.count({ where: { provider: "Integration" } })).toBe(0);
      expect(
        yield* db.connectorResourceMemberAccess.count({ where: { memberId: MEMBER.memberId } }),
      ).toBe(0);
      expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("refuses workspaces without the integrations flag", () =>
    Effect.gen(function* () {
      flagState.enabled = false;

      const handler = yield* preview;
      const exit = yield* handler({ urls: [DEPLOY_URL] }, Headers.empty).pipe(Effect.exit);

      expect(exit).toStrictEqual(Exit.fail(new AppsDisabledError()));
    }).pipe(Effect.provide(testLayer())),
  );
});

describe("AppReferencesRPC SearchIntegrationReferences", () => {
  const payload = { appId: APP_ID, kind: "deployment", query: "web" };

  it.effect("returns the app's results for one searchable kind", () =>
    Effect.gen(function* () {
      flagState.enabled = true;

      const handler = yield* search;

      expect(yield* handler(payload, Headers.empty)).toStrictEqual({
        items: [{ url: DEPLOY_URL, title: "Deploy dpl_1" }],
      });
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("maps unsearchable kinds and failed deliveries to semantic errors", () =>
    Effect.gen(function* () {
      flagState.enabled = true;

      const searchAnswering = (answerSearch: AppReferences["search"]) =>
        search.pipe(
          Effect.flatMap((handler) => handler(payload, Headers.empty)),
          Effect.provide(fakeReferences({ answerSearch })),
          Effect.exit,
        );
      const unsearchable = yield* searchAnswering(() =>
        Effect.fail(
          new IntegrationReferenceKindNotSearchableError({ appId: APP_ID, kind: "deployment" }),
        ),
      );
      const unavailable = yield* searchAnswering(() =>
        Effect.fail(
          new IntegrationReferenceSearchUnavailableError({ appId: APP_ID, reason: "timeout" }),
        ),
      );

      expect(unsearchable).toStrictEqual(
        Exit.fail(new AppReferenceKindNotSearchableError({ appId: APP_ID, kind: "deployment" })),
      );
      expect(unavailable).toStrictEqual(
        Exit.fail(new AppReferenceSearchUnavailableError({ appId: APP_ID })),
      );
    }).pipe(Effect.provide(testLayer())),
  );
});

describe("AppReferencesRPC ResolveIntegrationReferences in a circle", () => {
  const askedApps = vi.fn<(urls: ReadonlyArray<string>) => void>();

  const circleLayer = Layer.mergeAll(
    ReferencesTestLayer,
    Layer.succeed(
      AppReferences,
      AppReferences.make({
        resolveUrls: ({ urls }) =>
          Effect.sync(() => askedApps(urls)).pipe(Effect.as(Array.take(OUTCOMES, 1))),
        resolveTarget: () => Effect.die("unused"),
        search: () => Effect.die("unused"),
      }),
    ),
    actingAs(MEMBER),
  );

  const seedCircle = (external: boolean) =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const createdAt = new Date();

      return yield* db.team.create({
        data: {
          name: external ? "Partner launch" : "Launch",
          slug: external ? "partner-launch" : "launch",
          emoji: "#",
          orgId: REINTERSECT_ORG_ID,
          external,
          createdAt,
          head: { create: { createdAt } },
        },
        select: { id: true },
      });
    });

  it.effect("offers no app references in a Connect circle and never asks the app", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      flagState.enabled = true;
      askedApps.mockClear();

      const circle = yield* seedCircle(true);
      const handler = yield* resolve;
      const results = yield* handler(
        { urls: [DEPLOY_URL, DEPLOY_URL], circleId: circle.id, source: "paste" },
        Headers.empty,
      );

      expect(results).toStrictEqual([{ _tag: "Unmatched", url: DEPLOY_URL }]);
      expect(askedApps).not.toHaveBeenCalled();
      expect(yield* db.connectorResource.count({ where: { provider: "Integration" } })).toBe(0);
    }).pipe(Effect.provide(circleLayer)),
  );

  it.effect("treats a circle outside the workspace like a Connect circle", () =>
    Effect.gen(function* () {
      flagState.enabled = true;
      askedApps.mockClear();

      const handler = yield* resolve;
      const results = yield* handler(
        { urls: [DEPLOY_URL], circleId: "circle_elsewhere", source: "search" },
        Headers.empty,
      );

      expect(results).toStrictEqual([{ _tag: "Unmatched", url: DEPLOY_URL }]);
      expect(askedApps).not.toHaveBeenCalled();
    }).pipe(Effect.provide(circleLayer)),
  );

  it.effect("resolves pasted links in a workspace circle", () =>
    Effect.gen(function* () {
      flagState.enabled = true;
      askedApps.mockClear();

      const circle = yield* seedCircle(false);
      const handler = yield* resolve;
      const results = yield* handler(
        { urls: [DEPLOY_URL], circleId: circle.id, source: "paste" },
        Headers.empty,
      );

      expect(results).toStrictEqual([{ _tag: "Resolved", url: DEPLOY_URL, details: DETAILS }]);
      expect(askedApps).toHaveBeenCalledExactlyOnceWith([DEPLOY_URL]);
    }).pipe(Effect.provide(circleLayer)),
  );
});
