import { Composio as ComposioSdk } from "@composio/core";
import { VercelProvider } from "@composio/vercel";
import { Config, Effect, Option, Redacted, Schema } from "effect";
import { projectComposioFailure } from "#services/composio/utils";
import { ConnectorCatalogFetchError } from "./catalogErrors";

const PAGE_LIMIT = 1000;

const JsonObject = Schema.Record({ key: Schema.String, value: Schema.Unknown });

export const CatalogTool = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
  description: Schema.String,
  input_parameters: JsonObject,
  tags: Schema.Array(Schema.String),
  toolkit: Schema.Struct({ slug: Schema.String, name: Schema.String }),
  version: Schema.String,
  is_deprecated: Schema.Boolean,
  no_auth: Schema.Boolean,
});

export type CatalogTool = typeof CatalogTool.Type;

const NextCursor = Schema.optional(Schema.NullOr(Schema.String));

const ToolPage = Schema.Struct({
  items: Schema.Array(CatalogTool),
  next_cursor: NextCursor,
  total_items: Schema.Number,
});

const AuthConfigPage = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      status: Schema.Literal("ENABLED", "DISABLED"),
      toolkit: Schema.Struct({ slug: Schema.String }),
    }),
  ),
  next_cursor: NextCursor,
});

const ToolkitPage = Schema.Struct({
  items: Schema.Array(Schema.Struct({ slug: Schema.String, name: Schema.String })),
  next_cursor: NextCursor,
});

const AccountPage = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      user_id: Schema.String,
      status: Schema.String,
      is_disabled: Schema.Boolean,
      toolkit: Schema.Struct({ slug: Schema.String }),
    }),
  ),
  next_cursor: NextCursor,
});

export type CatalogAccountPage = typeof AccountPage.Type;

interface CatalogRequestOptions<A, I> {
  readonly operation: string;
  readonly schema: Schema.Schema<A, I>;
  readonly run: (signal: AbortSignal) => Promise<unknown>;
}

const catalogRequest = <A, I>({ operation, schema, run }: CatalogRequestOptions<A, I>) =>
  Effect.tryPromise({
    try: run,
    catch: (error) =>
      new ConnectorCatalogFetchError({
        operation,
        status: projectComposioFailure(error).statusCode,
        message: `Composio ${operation} failed`,
      }),
  }).pipe(
    Effect.flatMap(Schema.decodeUnknown(schema)),
    Effect.catchTag(
      "ParseError",
      () =>
        new ConnectorCatalogFetchError({
          operation,
          message: `Composio ${operation} returned an unexpected shape`,
        }),
    ),
    Effect.withSpan(`connectedTools.composio.${operation}`),
  );

const cursorOf = (cursor: Option.Option<string>) =>
  Option.match(cursor, { onNone: () => ({}), onSome: (value) => ({ cursor: value }) });

export interface ListToolsPageOptions {
  readonly toolkit: string;
  readonly cursor: Option.Option<string>;
}

export interface ListActiveAccountsPageOptions {
  readonly userIds: ReadonlyArray<string>;
  readonly cursor: Option.Option<string>;
}

export class ConnectorCatalogComposio extends Effect.Service<ConnectorCatalogComposio>()(
  "@reintersect/effect/connectedTools/ConnectorCatalogComposio",
  {
    effect: Effect.gen(function* () {
      const apiKey = yield* Config.redacted("COMPOSIO_API_KEY");

      const client = new ComposioSdk({
        provider: new VercelProvider(),
        apiKey: Redacted.value(apiKey),
      }).getClient();

      return {
        listToolsPage: ({ toolkit, cursor }: ListToolsPageOptions) =>
          catalogRequest({
            operation: "tools.list",
            schema: ToolPage,
            run: (signal) =>
              client.tools.list(
                {
                  toolkit_slug: toolkit,
                  limit: PAGE_LIMIT,
                  important: "false",
                  include_deprecated: true,
                  ...cursorOf(cursor),
                },
                { signal },
              ),
          }),
        retrieveTool: (slug: string) =>
          catalogRequest({
            operation: "tools.retrieve",
            schema: CatalogTool,
            run: (signal) =>
              client.tools.retrieve(slug, { toolkit_versions: "latest" }, { signal }),
          }),
        listAuthConfigsPage: (cursor: Option.Option<string>) =>
          catalogRequest({
            operation: "authConfigs.list",
            schema: AuthConfigPage,
            run: (signal) =>
              client.authConfigs.list({ limit: PAGE_LIMIT, ...cursorOf(cursor) }, { signal }),
          }),
        listProjectToolkitsPage: (cursor: Option.Option<string>) =>
          catalogRequest({
            operation: "toolkits.list",
            schema: ToolkitPage,
            run: (signal) =>
              client.toolkits.list(
                { managed_by: "project", limit: PAGE_LIMIT, ...cursorOf(cursor) },
                { signal },
              ),
          }),
        listActiveAccountsPage: ({ userIds, cursor }: ListActiveAccountsPageOptions) =>
          catalogRequest({
            operation: "connectedAccounts.list",
            schema: AccountPage,
            run: (signal) =>
              client.connectedAccounts.list(
                {
                  user_ids: [...userIds],
                  statuses: ["ACTIVE"],
                  order_by: "created_at",
                  order_direction: "desc",
                  limit: PAGE_LIMIT,
                  ...cursorOf(cursor),
                },
                { signal },
              ),
          }),
      };
    }),
  },
) {}
