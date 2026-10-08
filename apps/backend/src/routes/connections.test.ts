import { HttpServerRequest, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  ComposioConnectedAccountsCause,
  ComposioError,
  ComposioSessionCause,
} from "@reintersect/effect/errors";
import { Composio, Integrations, RedisClientService } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { type Context, Effect, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { ConnectionsRPCLive } from "#routes/connections";
import { ConnectionsRPC } from "#rpc";
import { agentConversationWritableBy } from "#services/realtimeActivityAccess";

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");
  return { BetterAuth: Context.GenericTag("ConnectionsTestBetterAuth") };
});

class PrismaRecordNotFoundTestError extends Schema.TaggedError<PrismaRecordNotFoundTestError>()(
  "PrismaRecordNotFoundError",
  {
    message: Schema.String,
  },
) {}

const MEMBER_ID = "member_owner";
const OTHER_MEMBER_ID = "member_intruder";

const paidFor = (memberId: string, role = "owner") =>
  new Paid({
    paid: true,
    org: { id: "org_1", name: "Reintersect" },
    member: {
      id: memberId,
      role,
      userId: "user_1",
      organizationId: "org_1",
      createdAt: new Date(0),
    },
    session: { userId: "user_1", activeOrganizationId: "org_1" },
    user: { id: "user_1", email: "owner@example.com" },
  });

const ownedAccount = {
  id: "ca_owned",
  status: "ACTIVE" as const,
  statusReason: null,
  isDisabled: false,
  createdAt: "2026-08-01T00:00:00.000Z",
  updatedAt: "2026-08-09T00:00:00.000Z",
  authConfig: { id: "ac_1", authScheme: "OAUTH2", isComposioManaged: true, isDisabled: false },
  toolkit: { slug: "gmail" },
  state: { authScheme: "OAUTH2", val: { access_token: "super-secret" } },
  data: { refresh_token: "also-secret" },
  params: { client_secret: "very-secret" },
};

const authorizeFailure = (statusCode?: number) => {
  const upstream = Object.assign(new Error("No auth configs found for toolkit linear"), {
    ...(statusCode !== undefined && { statusCode }),
  });

  return new ComposioError({
    cause: new ComposioSessionCause({
      message: "Failed to authorize toolkit for session",
      operation: "session.authorize",
      originalError: Option.some(upstream),
    }),
  });
};

interface UpstreamToolkitPage {
  readonly items: unknown[];
  readonly next_cursor: string | null;
}

interface ComposioStubOptions {
  accounts?: unknown[];
  workspaceAccounts?: unknown[];
  listFails?: boolean;
  onCreate?: (userId: string) => void;
  toolkitItems?: unknown[];
  toolkitPageAt?: (index: number) => UpstreamToolkitPage;
  onListRaw?: (cursor: string | undefined) => void;
  onDelete?: (id: string) => void;
  onAuthorize?: (toolkit: string, callbackUrl: string | undefined) => void;
  authorizeStatusCode?: number;
  authorizeFails?: boolean;
}

const composioStub = ({
  accounts = [ownedAccount],
  workspaceAccounts = [],
  listFails = false,
  onCreate,
  toolkitItems = [],
  toolkitPageAt,
  onListRaw,
  onDelete,
  onAuthorize,
  authorizeStatusCode,
  authorizeFails = false,
}: ComposioStubOptions = {}) => {
  const upstreamCalls = { count: 0 };

  return Layer.succeed(Composio, {
    connectedAccounts: {
      list: ({ userIds }: { userIds?: string[] }) =>
        listFails
          ? Effect.fail(
              new ComposioError({
                cause: new ComposioConnectedAccountsCause({
                  message: "boom",
                  operation: "connectedAccounts.list",
                  originalError: Option.some(new Error("secret upstream detail")),
                }),
              }),
            )
          : Effect.succeed({
              items: userIds?.[0]?.startsWith("workspace-") === true ? workspaceAccounts : accounts,
              nextCursor: null,
              totalPages: 1,
            }),
      delete: (id: string) => {
        onDelete?.(id);

        return Effect.succeed({ success: true });
      },
    },
    toolkits: {
      getBySlug: (slug: string) =>
        Effect.succeed({ name: `${slug} toolkit`, meta: { logo: `https://logo/${slug}` } }),
      listRaw: ({ cursor }: { cursor?: string }) => {
        const index = upstreamCalls.count;
        upstreamCalls.count += 1;
        onListRaw?.(cursor);

        return Effect.succeed(
          toolkitPageAt === undefined
            ? { items: toolkitItems, next_cursor: null }
            : toolkitPageAt(index),
        );
      },
      authorize: () => Effect.die(new Error("BeginConnection must authorize through a session")),
    },
    create: (userId: string) => {
      onCreate?.(userId);

      return Effect.succeed({
        authorize: ({ toolkit, callbackUrl }: { toolkit: string; callbackUrl?: string }) => {
          onAuthorize?.(toolkit, callbackUrl);

          return authorizeFails
            ? Effect.fail(authorizeFailure(authorizeStatusCode))
            : Effect.succeed({
                id: `ca_new_${toolkit}`,
                status: "INITIATED",
                redirectUrl: `https://auth/${toolkit}`,
              });
        },
      });
    },
  } as unknown as Composio);
};

interface OwnedIntegrationStub {
  readonly id: string;
  readonly provider: "Github" | "Linear";
  readonly composioConnectedAccountId: string | null;
}

interface InfraStubOptions {
  writableChatIds?: readonly string[];
  onConversationLookup?: (where: unknown) => void;
  messagesByChatId?: Readonly<Record<string, readonly string[]>>;
  onSchedule?: (jobId: string, request: { payload: Record<string, unknown> }) => void;
  onInterrupt?: (watchId: string) => void;
  ownedIntegrations?: readonly OwnedIntegrationStub[];
  onIntegrationBegin?: (provider: string) => void;
  onIntegrationDisconnect?: (provider: string) => void;
}

const infraStub = ({
  writableChatIds = ["chat_1"],
  onConversationLookup,
  messagesByChatId = { chat_1: ["msg_1"] },
  onSchedule,
  onInterrupt,
  ownedIntegrations = [],
  onIntegrationBegin,
  onIntegrationDisconnect,
}: InfraStubOptions = {}) =>
  Layer.mergeAll(
    KeyValueStore.layerMemory,
    Layer.succeed(RedisClientService, {
      expire: () => Effect.void,
      synchronizedFiberInterrupt: (watchId: string) => ({
        interrupt: Effect.sync(() => onInterrupt?.(watchId)),
      }),
    } as unknown as RedisClientService),
    Layer.succeed(PrismaService, {
      memberAgentConversation: {
        findFirstOrThrow: ({ where }: { where: { id: string } }) => {
          onConversationLookup?.(where);

          return writableChatIds.includes(where.id)
            ? Effect.succeed({ id: where.id })
            : Effect.fail(new PrismaRecordNotFoundTestError({ message: "not found" }));
        },
      },
      memberAgentConversationAssistantMessage: {
        findFirstOrThrow: ({
          where,
        }: {
          where: { id: string; event: { conversationId: string } };
        }) =>
          (messagesByChatId[where.event.conversationId] ?? []).includes(where.id)
            ? Effect.succeed({ id: where.id })
            : Effect.fail(new PrismaRecordNotFoundTestError({ message: "not found" })),
      },
    } as unknown as PrismaService),
    Layer.succeed(BackgroundJobs, ((jobId: string, request: { payload: Record<string, unknown> }) =>
      Effect.sync(() => onSchedule?.(jobId, request))) as unknown as BackgroundJobs),
    Layer.succeed(Integrations, {
      listForMember: () => Effect.succeed(ownedIntegrations),
      begin: ({ provider }: { provider: string }) => {
        onIntegrationBegin?.(provider);

        return Effect.succeed({ authorizeUrl: `https://owned/${provider.toLowerCase()}` });
      },
      disconnect: ({ provider }: { provider: string }) => {
        onIntegrationDisconnect?.(provider);

        return Effect.succeed({ removed: true });
      },
    } as unknown as Context.Tag.Service<typeof Integrations>),
  );

type HandlerName =
  | "ListConnections"
  | "RemoveConnection"
  | "PollConnection"
  | "ListAvailableToolkits"
  | "GetToolkit"
  | "BeginConnection"
  | "WatchConnection"
  | "StopConnectionWatch";

const runHandler = <A, E>(
  name: HandlerName,
  stub: Layer.Layer<Composio>,
  use: (handler: never) => Effect.Effect<A, E, never>,
  infra: InfraStubOptions = {},
) =>
  ConnectionsRPC.accessHandler(name).pipe(
    Effect.flatMap((handler) => use(handler as never)),
    Effect.provide(
      ConnectionsRPCLive.pipe(
        Layer.provide(Layer.mergeAll(stub, infraStub(infra), AnalyticsTestLayer)),
      ),
    ),
  );

describe("ConnectionsRPC ownership", () => {
  it.effect(
    "refuses to delete a connected account the member does not own",
    Effect.fn(function* () {
      const deleted: string[] = [];

      const error = yield* runHandler(
        "RemoveConnection",
        composioStub({ onDelete: (id) => deleted.push(id) }),
        (handler) =>
          (
            handler as unknown as (payload: {
              connectedAccountId: string;
            }) => Effect.Effect<unknown, { _tag: string }>
          )({ connectedAccountId: "ca_someone_else" }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(OTHER_MEMBER_ID)), Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(deleted).toEqual([]);
    }),
  );

  it.effect(
    "removes an owned integration through our own disconnect rather than Composio's delete",
    Effect.fn(function* () {
      const deleted: string[] = [];
      const disconnected: string[] = [];

      const result = yield* runHandler(
        "RemoveConnection",
        composioStub({ onDelete: (id) => deleted.push(id) }),
        (handler) =>
          (
            handler as unknown as (payload: { connectedAccountId: string }) => Effect.Effect<{
              removed: true;
            }>
          )({ connectedAccountId: "ca_owned_github" }),
        {
          ownedIntegrations: [
            {
              id: "ic_1",
              provider: "Github",
              composioConnectedAccountId: "ca_owned_github",
            },
          ],
          onIntegrationDisconnect: (provider) => disconnected.push(provider),
        },
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(result).toStrictEqual({ removed: true });
      expect(disconnected).toEqual(["Github"]);
      expect(deleted).toEqual([]);
    }),
  );

  it.effect(
    "deletes a connected account the member owns",
    Effect.fn(function* () {
      const deleted: string[] = [];

      const result = yield* runHandler(
        "RemoveConnection",
        composioStub({ onDelete: (id) => deleted.push(id) }),
        (handler) =>
          (
            handler as unknown as (payload: { connectedAccountId: string }) => Effect.Effect<{
              removed: true;
            }>
          )({ connectedAccountId: ownedAccount.id }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(result).toEqual({ removed: true });
      expect(deleted).toEqual([ownedAccount.id]);
    }),
  );

  it.effect(
    "refuses to poll a connected account the member does not own",
    Effect.fn(function* () {
      const error = yield* runHandler("PollConnection", composioStub(), (handler) =>
        (
          handler as unknown as (payload: {
            connectedAccountId: string;
          }) => Effect.Effect<unknown, { _tag: string }>
        )({ connectedAccountId: "ca_someone_else" }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)), Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
    }),
  );
});

describe("ConnectionsRPC ListConnections", () => {
  it.effect(
    "reports display detail without leaking credential fields",
    Effect.fn(function* () {
      const [connection] = yield* runHandler("ListConnections", composioStub(), (handler) =>
        (handler as unknown as () => Effect.Effect<Record<string, unknown>[]>)(),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(connection).toEqual({
        id: ownedAccount.id,
        toolkitSlug: "gmail",
        toolkitName: "gmail toolkit",
        status: "ACTIVE",
        statusReason: null,
        isDisabled: false,
        createdAt: ownedAccount.createdAt,
        scope: "member",
      });
    }),
  );

  it.effect(
    "maps a status outside the contract to FAILED",
    Effect.fn(function* () {
      const [connection] = yield* runHandler(
        "ListConnections",
        composioStub({ accounts: [{ ...ownedAccount, status: "SOMETHING_NEW" }] }),
        (handler) => (handler as unknown as () => Effect.Effect<Record<string, unknown>[]>)(),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(connection?.status).toBe("FAILED");
    }),
  );
});

describe("ConnectionsRPC BeginConnection", () => {
  const callBegin = (
    stub: Layer.Layer<Composio>,
    toolkitSlug = "notion",
    infra: InfraStubOptions = {},
  ) =>
    runHandler(
      "BeginConnection",
      stub,
      (handler) =>
        (
          handler as unknown as (payload: { toolkitSlug: string }) => Effect.Effect<
            {
              connectedAccountId: string | null;
              redirectUrl: string | null;
              status: string;
              ownedProvider: string | null;
            },
            { _tag: string; cause: { _tag: string; reason?: string } }
          >
        )({ toolkitSlug }),
      infra,
    );

  it.effect(
    "authorizes through a tool-router session rather than the project auth config",
    Effect.fn(function* () {
      const authorized: string[] = [];

      const result = yield* callBegin(
        composioStub({ onAuthorize: (t) => authorized.push(t) }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(authorized).toEqual(["notion"]);
      expect(result).toMatchObject({
        connectedAccountId: "ca_new_notion",
        redirectUrl: "https://auth/notion",
        status: "INITIATED",
        ownedProvider: null,
      });
    }),
  );

  it.effect(
    "uses a fixed native callback for the authenticated mobile scope and leaves web unchanged",
    Effect.fn(function* () {
      const callbacks: Array<string | undefined> = [];
      const stub = composioStub({
        onAuthorize: (_toolkit, callbackUrl) => callbacks.push(callbackUrl),
      });
      const begin = (scope: "member" | "workspace", mobile: boolean) =>
        runHandler("BeginConnection", stub, (handler) =>
          (
            handler as unknown as (payload: {
              toolkitSlug: string;
              scope: string;
            }) => Effect.Effect<unknown>
          )({ toolkitSlug: "notion", scope }),
        ).pipe(
          Effect.provideService(CurrentPaid, paidFor(MEMBER_ID, "admin")),
          Effect.provideService(
            HttpServerRequest.HttpServerRequest,
            HttpServerRequest.fromWeb(
              new Request("http://localhost/rpc", {
                headers: mobile ? { "x-reintersect-product": "mobile" } : undefined,
              }),
            ),
          ),
        );

      yield* begin("member", true);
      yield* begin("workspace", true);
      yield* begin("member", false);

      expect(callbacks).toEqual([
        "com.reintersect.mobile:///settings/agents/connectors",
        "com.reintersect.mobile:///settings/agents/workspace/connectors",
        undefined,
      ]);
    }),
  );

  it.effect(
    "reports a rejected toolkit as not connectable and keeps Composio's reason",
    Effect.fn(function* () {
      const error = yield* callBegin(
        composioStub({ authorizeFails: true, authorizeStatusCode: 400 }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)), Effect.flip);

      expect(error._tag).toBe("ConnectionError");
      expect(error.cause._tag).toBe("ConnectionNotConnectableCause");
      expect(error.cause.reason).toBe("No auth configs found for toolkit linear");
    }),
  );

  it.effect(
    "reports a failure Composio did not attribute to the request as upstream",
    Effect.fn(function* () {
      const error = yield* callBegin(composioStub({ authorizeFails: true })).pipe(
        Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)),
        Effect.flip,
      );

      expect(error.cause._tag).toBe("ConnectionUpstreamCause");
    }),
  );

  it.effect(
    "starts our own OAuth flow for a toolkit we own instead of a Composio-managed one",
    Effect.fn(function* () {
      const authorized: string[] = [];
      const begun: string[] = [];

      const result = yield* callBegin(
        composioStub({ onAuthorize: (t) => authorized.push(t) }),
        "github",
        { onIntegrationBegin: (provider) => begun.push(provider) },
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(begun).toEqual(["Github"]);
      expect(authorized).toEqual([]);
      expect(result).toStrictEqual({
        connectedAccountId: null,
        redirectUrl: "https://owned/github",
        status: "INITIATED",
        ownedProvider: "Github",
      });
    }),
  );

  it.effect(
    "matches an owned toolkit slug regardless of the casing the catalogue supplies",
    Effect.fn(function* () {
      const begun: string[] = [];

      const result = yield* callBegin(composioStub(), "Linear", {
        onIntegrationBegin: (provider) => begun.push(provider),
      }).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(begun).toEqual(["Linear"]);
      expect(result.ownedProvider).toBe("Linear");
    }),
  );
});

describe("ConnectionsRPC connection watch", () => {
  const watchPayload = {
    chatId: "chat_1",
    messageId: "msg_1",
    toolCallId: "call_1",
    connectedAccountId: ownedAccount.id,
    toolkitSlug: "gmail",
  };

  const callWatch = (payload: typeof watchPayload, infra: InfraStubOptions) =>
    runHandler(
      "WatchConnection",
      composioStub(),
      (handler) =>
        (
          handler as unknown as (
            payload: typeof watchPayload,
          ) => Effect.Effect<{ watchId: string }, { _tag: string }>
        )(payload),
      infra,
    );

  it.effect(
    "refuses to watch a chat the member cannot write",
    Effect.fn(function* () {
      const scheduled: string[] = [];

      const error = yield* callWatch(
        { ...watchPayload, chatId: "chat_someone_else" },
        { onSchedule: (jobId) => scheduled.push(jobId) },
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)), Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(scheduled).toEqual([]);
    }),
  );

  it.effect(
    "scopes the chat lookup to conversations the member can write",
    Effect.fn(function* () {
      const wheres: unknown[] = [];

      yield* callWatch(watchPayload, {
        onConversationLookup: (where) => wheres.push(where),
      }).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(wheres).toStrictEqual([
        {
          id: "chat_1",
          AND: [
            agentConversationWritableBy({ memberId: MEMBER_ID, orgId: "org_1", userId: "user_1" }),
          ],
        },
      ]);
    }),
  );

  it.effect(
    "refuses to watch a connected account the member does not own",
    Effect.fn(function* () {
      const scheduled: string[] = [];

      const error = yield* callWatch(
        { ...watchPayload, connectedAccountId: "ca_someone_else" },
        { onSchedule: (jobId) => scheduled.push(jobId) },
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)), Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(scheduled).toEqual([]);
    }),
  );

  it.effect(
    "refuses to watch a message that lives in another conversation",
    Effect.fn(function* () {
      const scheduled: string[] = [];

      const error = yield* callWatch(
        { ...watchPayload, messageId: "msg_in_another_chat" },
        {
          messagesByChatId: { chat_1: ["msg_1"], chat_someone_else: ["msg_in_another_chat"] },
          onSchedule: (jobId) => scheduled.push(jobId),
        },
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)), Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(scheduled).toEqual([]);
    }),
  );

  it.effect(
    "schedules a watcher scoped to the caller and returns its id",
    Effect.fn(function* () {
      const scheduled: { jobId: string; payload: Record<string, unknown> }[] = [];

      const { watchId } = yield* callWatch(watchPayload, {
        onSchedule: (jobId, request) => scheduled.push({ jobId, payload: request.payload }),
      }).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]?.jobId).toBe("watch-connection");
      expect(watchId.startsWith(`connection-watch_${MEMBER_ID}_`)).toBe(true);
      expect(scheduled[0]?.payload).toMatchObject({
        ...watchPayload,
        memberId: MEMBER_ID,
        watchId,
      });
    }),
  );

  it.effect(
    "stops a watcher the member owns through the shared interrupt signal",
    Effect.fn(function* () {
      const interrupted: string[] = [];
      const watchId = `connection-watch_${MEMBER_ID}_watch1`;

      const result = yield* runHandler(
        "StopConnectionWatch",
        composioStub(),
        (handler) =>
          (
            handler as unknown as (payload: { watchId: string }) => Effect.Effect<{ stopped: true }>
          )({ watchId }),
        { onInterrupt: (id) => interrupted.push(id) },
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(result).toEqual({ stopped: true });
      expect(interrupted).toEqual([watchId]);
    }),
  );

  it.effect(
    "refuses to stop a watcher another member started",
    Effect.fn(function* () {
      const interrupted: string[] = [];

      const error = yield* runHandler(
        "StopConnectionWatch",
        composioStub(),
        (handler) =>
          (
            handler as unknown as (payload: {
              watchId: string;
            }) => Effect.Effect<unknown, { _tag: string }>
          )({ watchId: `connection-watch_${OTHER_MEMBER_ID}_watch1` }),
        { onInterrupt: (id) => interrupted.push(id) },
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)), Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(interrupted).toEqual([]);
    }),
  );

  it.effect(
    "refuses to interrupt an arbitrary signal id such as a generation stream",
    Effect.fn(function* () {
      const interrupted: string[] = [];

      const error = yield* runHandler(
        "StopConnectionWatch",
        composioStub(),
        (handler) =>
          (
            handler as unknown as (payload: {
              watchId: string;
            }) => Effect.Effect<unknown, { _tag: string }>
          )({ watchId: "some_stream_id" }),
        { onInterrupt: (id) => interrupted.push(id) },
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)), Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(interrupted).toEqual([]);
    }),
  );
});

describe("ConnectionsRPC error mapping", () => {
  it.effect(
    "converts a Composio failure into ConnectionError without leaking the upstream cause",
    Effect.fn(function* () {
      const error = yield* runHandler(
        "RemoveConnection",
        composioStub({ listFails: true }),
        (handler) =>
          (
            handler as unknown as (payload: {
              connectedAccountId: string;
            }) => Effect.Effect<
              unknown,
              { _tag: string; message: string; cause: { _tag: string; operation: string } }
            >
          )({ connectedAccountId: ownedAccount.id }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)), Effect.flip);

      expect(error._tag).toBe("ConnectionError");
      expect(error.cause._tag).toBe("ConnectionUpstreamCause");
      expect(error.cause.operation).toBe("connectedAccounts.list");
      expect(JSON.stringify(error)).not.toContain("secret upstream detail");
    }),
  );
});

describe("ConnectionsRPC catalogue", () => {
  it.effect(
    "offers any auth scheme Composio can collect, but hides toolkits that need no connecting",
    Effect.fn(function* () {
      const items = [
        {
          slug: "gmail",
          name: "Gmail",
          meta: { logo: "l", description: "d" },
          composio_managed_auth_schemes: ["OAUTH2"],
        },
        {
          slug: "stripe",
          name: "Stripe",
          meta: { logo: "l", description: "d" },
          composio_managed_auth_schemes: ["API_KEY"],
        },
        { slug: "weather", name: "Weather", meta: { logo: "l", description: "d" }, no_auth: true },
      ];

      const result = yield* runHandler(
        "ListAvailableToolkits",
        composioStub({ toolkitItems: items }),
        (handler) =>
          (
            handler as unknown as (payload: Record<string, never>) => Effect.Effect<{
              items: ReadonlyArray<{ slug: string }>;
              nextCursor: string | null;
            }>
          )({}),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(result.items.map(({ slug }) => slug)).toEqual(["gmail", "stripe"]);
      expect(result.nextCursor).toBeNull();
    }),
  );

  it.effect(
    "asks upstream for one page and passes the cursor straight through",
    Effect.fn(function* () {
      const cursors: (string | undefined)[] = [];

      const result = yield* runHandler(
        "ListAvailableToolkits",
        composioStub({
          onListRaw: (cursor) => cursors.push(cursor),
          toolkitPageAt: () => ({
            items: [{ slug: "a", name: "A", meta: {} }],
            next_cursor: "next-page",
          }),
        }),
        (handler) =>
          (
            handler as unknown as (payload: { cursor: string }) => Effect.Effect<{
              items: ReadonlyArray<{ slug: string }>;
              nextCursor: string | null;
            }>
          )({ cursor: "given-cursor" }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID)));

      expect(cursors).toEqual(["given-cursor"]);
      expect(result.nextCursor).toBe("next-page");
    }),
  );
});

describe("ConnectionsRPC workspace scope", () => {
  const workspaceAccount = {
    ...ownedAccount,
    id: "ca_workspace",
    toolkit: { slug: "posthog" },
  };

  it.effect(
    "lists workspace rows alongside personal ones with their provenance",
    Effect.fn(function* () {
      const connections = yield* runHandler(
        "ListConnections",
        composioStub({ workspaceAccounts: [workspaceAccount] }),
        (handler) => (handler as unknown as () => Effect.Effect<Record<string, unknown>[]>)(),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID, "member")));

      expect(connections.map(({ id, scope }) => ({ id, scope }))).toEqual([
        { id: ownedAccount.id, scope: "member" },
        { id: "ca_workspace", scope: "workspace" },
      ]);
    }),
  );

  it.effect(
    "authorizes a workspace-scoped connection on the workspace composio user",
    Effect.fn(function* () {
      const created: string[] = [];

      const result = yield* runHandler(
        "BeginConnection",
        composioStub({ onCreate: (userId) => created.push(userId) }),
        (handler) =>
          (
            handler as unknown as (payload: {
              toolkitSlug: string;
              scope: string;
            }) => Effect.Effect<Record<string, unknown>>
          )({ toolkitSlug: "posthog", scope: "workspace" }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID, "admin")));

      expect(created).toEqual(["workspace-org_1"]);
      expect(result.connectedAccountId).toBe("ca_new_posthog");
    }),
  );

  it.effect(
    "refuses a workspace-scoped connection from a plain member",
    Effect.fn(function* () {
      const created: string[] = [];

      const error = yield* runHandler(
        "BeginConnection",
        composioStub({ onCreate: (userId) => created.push(userId) }),
        (handler) =>
          (
            handler as unknown as (payload: {
              toolkitSlug: string;
              scope: string;
            }) => Effect.Effect<unknown, { _tag: string }>
          )({ toolkitSlug: "posthog", scope: "workspace" }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID, "member")), Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(created).toEqual([]);
    }),
  );

  it.effect(
    "points workspace-scoped owned providers at the integrations settings",
    Effect.fn(function* () {
      const error = yield* runHandler("BeginConnection", composioStub(), (handler) =>
        (
          handler as unknown as (payload: {
            toolkitSlug: string;
            scope: string;
          }) => Effect.Effect<unknown, { _tag: string }>
        )({ toolkitSlug: "github", scope: "workspace" }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID, "owner")), Effect.flip);

      expect(error._tag).toBe("ConnectionError");
    }),
  );

  it.effect(
    "lets a plain member remove their own row but not a workspace row",
    Effect.fn(function* () {
      const deleted: string[] = [];
      const stub = composioStub({
        workspaceAccounts: [workspaceAccount],
        onDelete: (id) => deleted.push(id),
      });

      const error = yield* runHandler("RemoveConnection", stub, (handler) =>
        (
          handler as unknown as (payload: {
            connectedAccountId: string;
          }) => Effect.Effect<unknown, { _tag: string }>
        )({ connectedAccountId: "ca_workspace" }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID, "member")), Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(deleted).toEqual([]);

      yield* runHandler("RemoveConnection", stub, (handler) =>
        (handler as unknown as (payload: { connectedAccountId: string }) => Effect.Effect<unknown>)(
          { connectedAccountId: ownedAccount.id },
        ),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID, "member")));

      expect(deleted).toEqual([ownedAccount.id]);
    }),
  );

  it.effect(
    "lets an admin remove a workspace row",
    Effect.fn(function* () {
      const deleted: string[] = [];

      yield* runHandler(
        "RemoveConnection",
        composioStub({
          workspaceAccounts: [workspaceAccount],
          onDelete: (id) => deleted.push(id),
        }),
        (handler) =>
          (
            handler as unknown as (payload: {
              connectedAccountId: string;
            }) => Effect.Effect<unknown>
          )({ connectedAccountId: "ca_workspace" }),
      ).pipe(Effect.provideService(CurrentPaid, paidFor(MEMBER_ID, "admin")));

      expect(deleted).toEqual(["ca_workspace"]);
    }),
  );
});
