import type { ConnectorExecuteItem } from "@reintersect/database/agentTranscript";
import type {
  ComposioConnections,
  ComposioRawResponse,
  ComposioToolRef,
} from "@reintersect/effect/services";
import type { ExecuteConnectorToolsOptions, ExecuteItemContext } from "./executeTypes";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  AnalyticsService,
  Composio,
  ComposioExecuteClient,
  ConnectedToolExecuteCatalog,
  GITHUB_MUTATION_REJECTION,
  RedisClientService,
} from "@reintersect/effect/services";
import {
  Array,
  Chunk,
  Duration,
  Effect,
  Fiber,
  Layer,
  Option,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { vi } from "vitest";
import { composioItemStream } from "./executeComposio";

vi.mock("@reintersect/effect/services", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/effect/services")>();
  const effect = await import("effect");

  return {
    ...original,
    readToolkitMetadata: () => effect.Effect.succeed({ name: "Linear" }),
  };
});

const composioRef = (slug: string, toolkit: string, readOnly: boolean): ComposioToolRef => ({
  source: "composio",
  slug,
  toolkit,
  version: "20261001_00",
  readOnly,
  destructive: false,
  noAuth: false,
  inputSchema: {},
});

const LIST_ISSUES = composioRef("LINEAR_LIST_ISSUES", "linear", true);

const CREATE_ISSUE = composioRef("LINEAR_CREATE_ISSUE", "linear", false);

const MERGE_PULL_REQUEST = composioRef("GITHUB_MERGE_A_PULL_REQUEST", "github", false);

const ITEM_INDEX = 2;

const OK: ComposioRawResponse = { successful: true, data: { issues: [] }, error: null };

const NOT_FOUND: ComposioRawResponse = {
  successful: false,
  data: { status_code: 404, message: "Issue ENG-404 was not found" },
  error: null,
};

const OPTIONS: ExecuteConnectorToolsOptions = {
  actor: { memberId: "member-1", orgId: "org-1", userId: "user-1" },
  mode: "attended",
  agentKind: "reintersect",
  conversationId: "chat-1",
  toolCallId: "call-1",
  items: [],
  codingToolsActive: false,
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
]);

const collectItem = (options: ExecuteConnectorToolsOptions, ref: ComposioToolRef) => {
  const context: ExecuteItemContext = {
    run: {
      options,
      catalogActor: { memberId: "member-1", orgId: "org-1" },
      approvalTurn: Option.none(),
      inputTurn: Option.none(),
      composioConnections: Effect.succeed(CONNECTIONS),
      mcpConnector: () => Effect.succeedNone,
    },
    index: ITEM_INDEX,
    input: { tool_slug: ref.slug, arguments: { title: "Fix login" } },
  };

  return composioItemStream(context, ref).pipe(
    Stream.runCollect,
    Effect.map(Chunk.toReadonlyArray),
  );
};

const statusesOf = (items: ReadonlyArray<ConnectorExecuteItem>) =>
  Array.map(items, ({ status }) => status);

interface CapturedEvent {
  readonly subject: unknown;
  readonly event: string;
  readonly properties: unknown;
}

interface HarnessOptions {
  readonly composio?: Effect.Effect<ComposioRawResponse>;
  readonly analyticsDown?: boolean;
}

const makeHarness = ({ composio = Effect.succeed(OK), analyticsDown = false }: HarnessOptions) =>
  Effect.gen(function* () {
    const captured = yield* Ref.make<ReadonlyArray<CapturedEvent>>([]);
    const executed = yield* Ref.make<ReadonlyArray<string>>([]);

    const analytics = {
      forSubject: (subject: unknown) => ({
        capture: (event: string, properties: unknown) =>
          analyticsDown
            ? Effect.die(new Error("PostHog is down"))
            : Ref.update(captured, (events) => [...events, { subject, event, properties }]),
      }),
    };
    const client = ComposioExecuteClient.make({
      execute: ({ slug }) =>
        Ref.update(executed, (all) => [...all, slug]).pipe(Effect.zipRight(composio)),
      currentVersion: () => Effect.succeedNone,
    });
    const catalog = {
      resolve: () => Effect.die(new Error("Composio items resolve before they stream")),
      suggest: () => Effect.succeed([]),
      removeTool: () => Effect.void,
      updateToolVersion: () => Effect.void,
      recordConnectionFailure: () => Effect.void,
    };

    return {
      captured,
      executed,
      layer: Layer.mergeAll(
        Layer.succeed(AnalyticsService, analytics as never),
        Layer.succeed(ComposioExecuteClient, client),
        Layer.succeed(ConnectedToolExecuteCatalog, catalog),
        Layer.succeed(Composio, {} as never),
        Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
        Layer.succeed(RedisClientService, {} as never),
      ),
    };
  });

describe("composioItemStream analytics", () => {
  it.effect("records one closed composio_tool_call_completed event for a succeeded item", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      const items = yield* collectItem(OPTIONS, LIST_ISSUES).pipe(Effect.provide(harness.layer));

      expect(statusesOf(items)).toEqual(["running", "succeeded"]);
      expect(yield* Ref.get(harness.captured)).toEqual([
        {
          subject: OPTIONS.actor,
          event: "composio_tool_call_completed",
          properties: {
            toolkit: "linear",
            tool_slug: "LINEAR_LIST_ISSUES",
            conversation_id: "chat-1",
            tool_call_id: "call-1",
            item_index: ITEM_INDEX,
            agent_kind: "reintersect",
            status: "succeeded",
            blocked: false,
            read_only: true,
            attended: true,
            $insert_id: "composio-tool-call-chat-1-call-1-2",
          },
        },
      ]);
    }),
  );

  it.effect("records an upstream failure without its error text", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ composio: Effect.succeed(NOT_FOUND) });

      const items = yield* collectItem(OPTIONS, LIST_ISSUES).pipe(Effect.provide(harness.layer));

      expect(statusesOf(items)).toEqual(["running", "failed"]);
      expect(yield* Ref.get(harness.captured)).toEqual([
        expect.objectContaining({
          event: "composio_tool_call_completed",
          properties: expect.objectContaining({ status: "failed", blocked: false }),
        }),
      ]);
      expect(JSON.stringify(yield* Ref.get(harness.captured))).not.toContain("ENG-404");
    }),
  );

  it.effect("records a timed-out write once, only after the item timeout", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ composio: Effect.never });

      const fiber = yield* collectItem(
        {
          ...OPTIONS,
          mode: "unattended",
          agentKind: "circle_agent",
          conversationId: undefined,
        },
        CREATE_ISSUE,
      ).pipe(Effect.provide(harness.layer), Effect.fork);

      yield* TestClock.adjust(Duration.millis(200));

      expect(yield* Ref.get(harness.captured)).toEqual([]);

      yield* TestClock.adjust(Duration.minutes(15));

      const items = yield* Fiber.join(fiber);

      expect(statusesOf(items)).toEqual(["running", "timed-out"]);
      expect(yield* Ref.get(harness.captured)).toEqual([
        {
          subject: OPTIONS.actor,
          event: "composio_tool_call_completed",
          properties: {
            toolkit: "linear",
            tool_slug: "LINEAR_CREATE_ISSUE",
            tool_call_id: "call-1",
            item_index: ITEM_INDEX,
            agent_kind: "circle_agent",
            status: "timed-out",
            blocked: false,
            read_only: false,
            attended: false,
            $insert_id: "composio-tool-call-call-1-2",
          },
        },
      ]);
    }),
  );

  it.effect("records the guarded GitHub rejection as blocked without running the tool", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      const items = yield* collectItem(
        { ...OPTIONS, codingToolsActive: true },
        MERGE_PULL_REQUEST,
      ).pipe(Effect.provide(harness.layer));

      expect(statusesOf(items)).toEqual(["failed"]);
      expect(items[0]?.error).toBe(GITHUB_MUTATION_REJECTION);
      expect(yield* Ref.get(harness.executed)).toEqual([]);
      expect(yield* Ref.get(harness.captured)).toEqual([
        {
          subject: OPTIONS.actor,
          event: "composio_tool_call_completed",
          properties: {
            toolkit: "github",
            tool_slug: "GITHUB_MERGE_A_PULL_REQUEST",
            conversation_id: "chat-1",
            tool_call_id: "call-1",
            item_index: ITEM_INDEX,
            agent_kind: "reintersect",
            status: "failed",
            blocked: true,
            read_only: false,
            attended: true,
            $insert_id: "composio-tool-call-chat-1-call-1-2",
          },
        },
      ]);
    }),
  );

  it.effect("keeps the settled item when analytics fails", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ analyticsDown: true });

      const items = yield* collectItem(OPTIONS, LIST_ISSUES).pipe(Effect.provide(harness.layer));
      const guarded = yield* collectItem(
        { ...OPTIONS, codingToolsActive: true },
        MERGE_PULL_REQUEST,
      ).pipe(Effect.provide(harness.layer));

      expect(statusesOf(items)).toEqual(["running", "succeeded"]);
      expect(items[1]?.response).toEqual({ successful: true, data: { issues: [] }, error: null });
      expect(statusesOf(guarded)).toEqual(["failed"]);
      expect(yield* Ref.get(harness.captured)).toEqual([]);
    }),
  );
});
