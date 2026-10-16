import type { ComposioConnections } from "#services/connectedTools/catalogTypes";
import type { ComposioToolRef, ConnectedToolRef } from "#services/connectedTools/types";
import type { ComposioExecution, ComposioRawResponse, ConnectionFailure } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Fiber, Layer, Option, Ref, TestClock } from "effect";
import { ConnectedToolExecuteCatalog } from "./catalogAccess";
import { ComposioExecuteClient } from "./client";
import { executeComposioItem } from "./composio";
import {
  ComposioAccountGoneError,
  ComposioToolGoneError,
  ComposioToolVersionGoneError,
} from "./errors";
import { TOOL_VERSION_CHANGED_MESSAGE } from "./failures";

const ACTOR = { memberId: "member-1", orgId: "org-1" };

const PINNED = "20261001_00";

const CURRENT = "20261101_00";

const READ: ComposioToolRef = {
  source: "composio",
  slug: "LINEAR_LIST_ISSUES",
  toolkit: "linear",
  version: PINNED,
  readOnly: true,
  destructive: false,
  noAuth: false,
  inputSchema: {},
};

const WRITE: ComposioToolRef = { ...READ, slug: "LINEAR_CREATE_ISSUE", readOnly: false };

const WEB_SEARCH: ComposioToolRef = {
  ...READ,
  slug: "COMPOSIO_SEARCH_WEB",
  toolkit: "composio_search",
  noAuth: true,
};

const CONNECTIONS: ComposioConnections = new Map([
  [
    "linear",
    {
      toolkit: "linear",
      authType: "user",
      personalAccountId: Option.some("ca_linear_member"),
      workspaceAccountId: Option.none(),
    },
  ],
  [
    "slack",
    {
      toolkit: "slack",
      authType: "both",
      personalAccountId: Option.some("ca_slack_member"),
      workspaceAccountId: Option.some("ca_slack_workspace"),
    },
  ],
] as const);

const OK: ComposioRawResponse = { successful: true, data: { issues: [] }, error: null };

const upstream = (status: number, message: string): ComposioRawResponse => ({
  successful: false,
  data: { http_error: message, status_code: status, message },
  error: message,
});

type Attempt = Effect.Effect<
  ComposioRawResponse,
  ComposioToolGoneError | ComposioToolVersionGoneError | ComposioAccountGoneError
>;

interface HarnessOptions {
  readonly attempts: ReadonlyArray<Attempt>;
  readonly current?: Option.Option<string>;
}

const makeHarness = ({ attempts, current = Option.some(CURRENT) }: HarnessOptions) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<ComposioExecution>>([]);
    const healed = yield* Ref.make<ReadonlyArray<string>>([]);
    const failures = yield* Ref.make<ReadonlyArray<ConnectionFailure>>([]);

    const client = ComposioExecuteClient.make({
      execute: (execution) =>
        Ref.getAndUpdate(calls, (all) => [...all, execution]).pipe(
          Effect.flatMap(
            (all) => attempts[Math.min(all.length, attempts.length - 1)] ?? Effect.succeed(OK),
          ),
        ),
      currentVersion: () => Effect.succeed(current),
    });
    const catalog = {
      resolve: () => Effect.die("resolve is not used here"),
      suggest: () => Effect.succeed(["LINEAR_GET_ISSUE"]),
      removeTool: (ref: ConnectedToolRef) =>
        Ref.update(healed, (all) => [...all, `remove:${ref.slug}`]),
      updateToolVersion: (ref: ComposioToolRef, version: string) =>
        Ref.update(healed, (all) => [...all, `version:${ref.slug}:${version}`]),
      recordConnectionFailure: (failure: ConnectionFailure) =>
        Ref.update(failures, (all) => [...all, failure]),
    };

    return {
      calls,
      healed,
      failures,
      layer: Layer.mergeAll(
        Layer.succeed(ComposioExecuteClient, client),
        Layer.succeed(ConnectedToolExecuteCatalog, catalog),
      ),
    };
  });

const run = (ref: ComposioToolRef, auth?: unknown) =>
  executeComposioItem({
    ref,
    actor: ACTOR,
    arguments: { first: 10 },
    auth,
    connections: Effect.succeed(CONNECTIONS),
    timeout: Duration.minutes(15),
  });

const runWithClock = (ref: ComposioToolRef) =>
  Effect.gen(function* () {
    const fiber = yield* Effect.fork(run(ref));

    yield* TestClock.adjust(Duration.seconds(10));

    return yield* Fiber.join(fiber);
  });

describe("executeComposioItem", () => {
  it.effect("retries a read twice on a server error and returns the answer", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        attempts: [
          Effect.succeed(upstream(503, "Service Unavailable")),
          Effect.succeed(upstream(502, "Bad Gateway")),
          Effect.succeed(OK),
        ],
      });

      const outcome = yield* runWithClock(READ).pipe(Effect.provide(harness.layer));

      expect(outcome).toEqual({
        status: "succeeded",
        response: { successful: true, data: { issues: [] }, error: null },
      });
      expect((yield* Ref.get(harness.calls)).length).toBe(3);
    }),
  );

  it.effect("stops a read after two retries and says retrying may help", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        attempts: [Effect.succeed(upstream(503, "Service Unavailable"))],
      });

      const outcome = yield* runWithClock(READ).pipe(Effect.provide(harness.layer));

      expect(outcome.status).toBe("failed");
      expect(outcome.response.error).toBe(
        "linear had a server error (HTTP 503): Service Unavailable. Retrying may help.",
      );
      expect((yield* Ref.get(harness.calls)).length).toBe(3);
    }),
  );

  it.effect("runs a write exactly once, even after a server error", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        attempts: [Effect.succeed(upstream(503, "Service Unavailable")), Effect.succeed(OK)],
      });

      const outcome = yield* runWithClock(WRITE).pipe(Effect.provide(harness.layer));

      expect(outcome.status).toBe("failed");
      expect((yield* Ref.get(harness.calls)).length).toBe(1);
    }),
  );

  it.effect("runs with the member's explicit account and the pinned version", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ attempts: [Effect.succeed(OK)] });

      yield* run(READ).pipe(Effect.provide(harness.layer));

      expect(yield* Ref.get(harness.calls)).toEqual([
        {
          slug: "LINEAR_LIST_ISSUES",
          version: PINNED,
          userId: "member-1",
          connectedAccountId: Option.some("ca_linear_member"),
          arguments: { first: 10 },
          timeout: Duration.minutes(15),
        },
      ]);
    }),
  );

  it.effect("runs a no-auth tool as the member without reading connections", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ attempts: [Effect.succeed(OK)] });

      const outcome = yield* executeComposioItem({
        ref: WEB_SEARCH,
        actor: ACTOR,
        arguments: { query: "effect schema" },
        auth: undefined,
        connections: Effect.die("connections are not read for no-auth tools"),
        timeout: Duration.minutes(15),
      }).pipe(Effect.provide(harness.layer));

      expect(outcome.status).toBe("succeeded");
      expect(yield* Ref.get(harness.calls)).toEqual([
        expect.objectContaining({ userId: "member-1", connectedAccountId: Option.none() }),
      ]);
    }),
  );

  it.effect("fails without calling Composio when routing needs an auth choice", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ attempts: [Effect.succeed(OK)] });

      const outcome = yield* run({ ...READ, slug: "SLACK_LIST_CHANNELS", toolkit: "slack" }).pipe(
        Effect.provide(harness.layer),
      );

      expect(outcome.status).toBe("failed");
      expect(outcome.response.error).toContain("Both a personal and a workspace connection exist");
      expect(yield* Ref.get(harness.calls)).toEqual([]);
    }),
  );

  it.effect("records an auth failure and asks the member to reconnect on a 401", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        attempts: [Effect.succeed(upstream(401, "Unauthorized"))],
      });

      const outcome = yield* run(READ).pipe(Effect.provide(harness.layer));

      expect(outcome.response.error).toBe(
        "linear rejected the member's connection (HTTP 401): Unauthorized. Retrying won't help. Ask the member to reconnect linear with createConnection.",
      );
      expect(yield* Ref.get(harness.failures)).toEqual([
        {
          actor: ACTOR,
          toolkit: "linear",
          scope: "personal",
          connectedAccountId: "ca_linear_member",
          reason: "unauthorized",
        },
      ]);
    }),
  );

  it.effect("reports a disconnected account so its cached connection is dropped", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        attempts: [Effect.fail(new ComposioAccountGoneError({ slug: READ.slug }))],
      });

      const outcome = yield* run(READ).pipe(Effect.provide(harness.layer));

      expect(outcome.response.error).toBe(
        "The linear connection this tool used no longer exists, so it did not run. Retrying won't help. Ask the member to reconnect linear with createConnection.",
      );
      expect(yield* Ref.get(harness.failures)).toEqual([
        expect.objectContaining({ reason: "missing", connectedAccountId: "ca_linear_member" }),
      ]);
      expect((yield* Ref.get(harness.calls)).length).toBe(1);
    }),
  );

  it.effect("removes a tool Composio no longer has and suggests others", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        attempts: [Effect.fail(new ComposioToolGoneError({ slug: READ.slug }))],
        current: Option.none(),
      });

      const outcome = yield* run(READ).pipe(Effect.provide(harness.layer));

      expect(outcome).toEqual({
        status: "failed",
        response: {
          successful: false,
          data: { did_you_mean: ["LINEAR_GET_ISSUE"] },
          error: "This tool no longer exists. Retrying won't help. Did you mean LINEAR_GET_ISSUE?",
        },
      });
      expect(yield* Ref.get(harness.healed)).toEqual(["remove:LINEAR_LIST_ISSUES"]);
    }),
  );

  it.effect("retries a read once at the current version when the pinned one is gone", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        attempts: [
          Effect.fail(new ComposioToolVersionGoneError({ slug: READ.slug, version: PINNED })),
          Effect.succeed(OK),
        ],
      });

      const outcome = yield* run(READ).pipe(Effect.provide(harness.layer));

      expect(outcome.status).toBe("succeeded");
      expect(yield* Ref.get(harness.healed)).toEqual([`version:LINEAR_LIST_ISSUES:${CURRENT}`]);
      expect((yield* Ref.get(harness.calls)).map(({ version }) => version)).toEqual([
        PINNED,
        CURRENT,
      ]);
    }),
  );

  it.effect("heals the version but never reruns a write", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        attempts: [
          Effect.fail(new ComposioToolVersionGoneError({ slug: WRITE.slug, version: PINNED })),
          Effect.succeed(OK),
        ],
      });

      const outcome = yield* run(WRITE).pipe(Effect.provide(harness.layer));

      expect(outcome.response.error).toBe(TOOL_VERSION_CHANGED_MESSAGE);
      expect(yield* Ref.get(harness.healed)).toEqual([`version:LINEAR_CREATE_ISSUE:${CURRENT}`]);
      expect((yield* Ref.get(harness.calls)).length).toBe(1);
    }),
  );

  it.effect("says a tool is gone when the version rerun is gone too, without wiping it", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        attempts: [
          Effect.fail(new ComposioToolVersionGoneError({ slug: READ.slug, version: PINNED })),
        ],
      });

      const outcome = yield* run(READ).pipe(Effect.provide(harness.layer));

      expect(outcome.response.error).toContain("This tool no longer exists.");
      expect(yield* Ref.get(harness.healed)).toEqual([`version:LINEAR_LIST_ISSUES:${CURRENT}`]);
      expect((yield* Ref.get(harness.calls)).length).toBe(2);
    }),
  );
});
