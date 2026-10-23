import type { ComposioError } from "@reintersect/effect/errors";
import type { ConnectionScope, ToolkitSummary } from "#schema/index";
import {
  Composio,
  composioWorkspaceUserId,
  readToolkitMetadata,
} from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { ConnectionError, ConnectionUpstreamCause } from "#errors/index";

export const DEFAULT_TOOLKIT_PAGE_SIZE = 100;

export const upstreamFailure = (operation: string, message: string) =>
  new ConnectionError({ message, cause: new ConnectionUpstreamCause({ operation }) });

const composioStatusCode = (error: unknown) =>
  error instanceof Error && "statusCode" in error && typeof error.statusCode === "number"
    ? Option.some(error.statusCode)
    : Option.none();

export const vendorNeutralConnectionReason = (reason: string) =>
  reason
    .replaceAll(/composio search/giu, "web search")
    .replaceAll(/composio connection/giu, "connected-app connection")
    .replaceAll(/composio authorization/giu, "connected-app authorization")
    .replaceAll(/composio/giu, "connected-app provider");

export const describeComposioFailure = ({ cause }: ComposioError) => {
  const original = cause.originalError;

  return {
    reason: Option.match(original, {
      onNone: () => vendorNeutralConnectionReason(cause.message),
      onSome: (error) =>
        vendorNeutralConnectionReason(error instanceof Error ? error.message : cause.message),
    }),
    isRequestFault: Option.match(Option.flatMap(original, composioStatusCode), {
      onNone: () => false,
      onSome: (status) => status >= 400 && status < 500,
    }),
  };
};

export const readToolkitDetails = Effect.fn("connections.readToolkitDetails")(function* (
  slug: string,
) {
  return yield* readToolkitMetadata(slug).pipe(
    Effect.catchTag("ComposioError", () =>
      Effect.fail(upstreamFailure("toolkits.getBySlug", "Failed to load toolkit details")),
    ),
  );
});

interface ListToolkitPageOptions {
  readonly search?: string;
  readonly cursor?: string;
  readonly limit?: number;
}

const isBrowsableToolkit = (toolkit: { slug: string; no_auth?: boolean }) =>
  toolkit.no_auth !== true &&
  !["vercel_mcp", "vercel_ai_gateway"].includes(toolkit.slug.toLowerCase());

const toToolkitSummary = (toolkit: {
  slug: string;
  name: string;
  meta: { description?: string };
}): ToolkitSummary => ({
  slug: toolkit.slug,
  name: toolkit.name,
  description: toolkit.meta.description,
});

export const listToolkitPage = Effect.fn("connections.listToolkitPage")(function* ({
  search,
  cursor,
  limit,
}: ListToolkitPageOptions) {
  const composio = yield* Composio;

  const response = yield* composio.toolkits
    .listRaw({
      search,
      cursor,
      limit: limit ?? DEFAULT_TOOLKIT_PAGE_SIZE,
      sortBy: search ? undefined : "usage",
    })
    .pipe(
      Effect.catchTag("ComposioError", () =>
        Effect.fail(upstreamFailure("toolkits.listRaw", "Failed to search available apps")),
      ),
    );

  const connectable = Array.filter(response.items, isBrowsableToolkit);

  yield* Effect.annotateCurrentSpan({
    "toolkits.returned": response.items.length,
    "toolkits.connectable": connectable.length,
  });

  return {
    items: Array.map(connectable, toToolkitSummary),
    nextCursor: response.next_cursor ?? null,
  };
});

export const listMemberConnections = Effect.fn("connections.listMemberConnections")(function* (
  memberId: string,
) {
  const composio = yield* Composio;

  const { items } = yield* composio.connectedAccounts
    .list({ userIds: [memberId] })
    .pipe(
      Effect.catchTag("ComposioError", () =>
        Effect.fail(upstreamFailure("connectedAccounts.list", "Failed to load your connections")),
      ),
    );

  return items;
});

type ConnectedAccountItem = Effect.Effect.Success<ReturnType<typeof listMemberConnections>>[number];

type ScopedConnectedAccount = ConnectedAccountItem & { readonly scope: ConnectionScope };

interface ListReachableConnectionsOptions {
  readonly memberId: string;
  readonly orgId: string;
}

export const listReachableConnections = Effect.fn("connections.listReachableConnections")(
  function* ({ memberId, orgId }: ListReachableConnectionsOptions) {
    const [member, workspace] = yield* Effect.all(
      [listMemberConnections(memberId), listMemberConnections(composioWorkspaceUserId(orgId))],
      { concurrency: 2 },
    );

    return Array.appendAll(
      Array.map(member, (account): ScopedConnectedAccount => ({ ...account, scope: "member" })),
      Array.map(
        workspace,
        (account): ScopedConnectedAccount => ({ ...account, scope: "workspace" }),
      ),
    );
  },
);
