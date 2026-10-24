import type { ConnectedToolActor, ConnectedToolScope } from "#services/connectedTools/types";
import type { ConnectorCatalogFetchError } from "./catalogErrors";
import type {
  ComposioAuthType,
  ComposioConnections,
  ComposioToolkitConnection,
  ConnectedToolsSearchActor,
} from "./catalogTypes";
import { Array, Duration, Effect, HashSet, Option, pipe, Schema } from "effect";
import { composioWorkspaceUserId } from "#services/integrations/composioSync";
import { RedisClientService } from "#services/redis";
import { allowedPersonalToolkits } from "./catalogAllowlist";
import { ConnectorCatalogComposio } from "./catalogComposio";

export const CONNECTION_STATE_TTL = Duration.seconds(60);

export interface ScopeAccount {
  readonly id: string;
  readonly toolkit: string;
}

const CachedAccounts = Schema.parseJson(
  Schema.Array(Schema.Struct({ id: Schema.String, toolkit: Schema.String })),
);

export interface ConnectionScopeKeyOptions {
  readonly actor: ConnectedToolActor;
  readonly scope: ConnectedToolScope;
}

export const connectionStateKey = ({ actor, scope }: ConnectionScopeKeyOptions) =>
  scope === "personal"
    ? `reintersect::connected-tools::connections::{${actor.orgId}}::user::${actor.memberId}`
    : `reintersect::connected-tools::connections::{${actor.orgId}}::workspace`;

const composioUserIdOf = ({ actor, scope }: ConnectionScopeKeyOptions) =>
  scope === "personal" ? actor.memberId : composioWorkspaceUserId(actor.orgId);

const fetchActiveAccounts = (userId: string) => {
  const page = (
    cursor: Option.Option<string>,
  ): Effect.Effect<
    ReadonlyArray<ScopeAccount>,
    ConnectorCatalogFetchError,
    ConnectorCatalogComposio
  > =>
    Effect.gen(function* () {
      const composio = yield* ConnectorCatalogComposio;

      const response = yield* composio.listActiveAccountsPage({ userIds: [userId], cursor });
      const accounts = Array.filterMap(response.items, (item) =>
        item.user_id === userId && item.status === "ACTIVE" && !item.is_disabled
          ? Option.some({ id: item.id, toolkit: item.toolkit.slug.toLowerCase() })
          : Option.none(),
      );
      const next = Option.fromNullable(response.next_cursor);

      if (Option.isNone(next)) return accounts;

      return [...accounts, ...(yield* page(next))];
    });

  return page(Option.none());
};

export const readScopeAccounts = Effect.fn("connectedTools.connections.readScope")(function* (
  options: ConnectionScopeKeyOptions,
) {
  const redis = yield* RedisClientService;

  const key = connectionStateKey(options);
  const cached = yield* redis.get(key).pipe(Effect.orElseSucceed(() => null));
  const decoded = pipe(
    Option.fromNullable(cached),
    Option.flatMap(Schema.decodeUnknownOption(CachedAccounts)),
  );

  if (Option.isSome(decoded)) return decoded.value;

  const accounts = yield* fetchActiveAccounts(composioUserIdOf(options));

  yield* redis
    .set(key, JSON.stringify(accounts), { expire: CONNECTION_STATE_TTL })
    .pipe(
      Effect.catchAll((cause) =>
        Effect.logDebug("Could not cache the connected-tools connection state", { cause }),
      ),
    );

  return accounts;
});

export const invalidateConnectionState = Effect.fn("connectedTools.connections.invalidate")(
  function* (options: ConnectionScopeKeyOptions) {
    const redis = yield* RedisClientService;

    yield* redis.delete(connectionStateKey(options)).pipe(
      Effect.catchAll((cause) =>
        Effect.logWarning("Could not invalidate the connected-tools connection state", {
          cause,
        }),
      ),
    );
  },
);

export const authTypeOf = (personal: boolean, workspace: boolean) => {
  if (personal && workspace) return Option.some<ComposioAuthType>("both");
  if (personal) return Option.some<ComposioAuthType>("user");
  if (workspace) return Option.some<ComposioAuthType>("workspace");

  return Option.none<ComposioAuthType>();
};

const firstAccountOf = (accounts: ReadonlyArray<ScopeAccount>, toolkit: string) =>
  Option.map(
    Array.findFirst(accounts, (account) => account.toolkit === toolkit),
    (account) => account.id,
  );

export interface ConnectionAccounts {
  readonly personal: ReadonlyArray<ScopeAccount>;
  readonly workspace: ReadonlyArray<ScopeAccount>;
}

export const buildComposioConnections = ({
  personal,
  workspace,
}: ConnectionAccounts): ComposioConnections => {
  const toolkits = HashSet.fromIterable(
    Array.map([...personal, ...workspace], (account) => account.toolkit),
  );

  return new Map(
    Array.filterMap(HashSet.toValues(toolkits), (toolkit) => {
      const personalAccountId = firstAccountOf(personal, toolkit);
      const workspaceAccountId = firstAccountOf(workspace, toolkit);

      return Option.map(
        authTypeOf(Option.isSome(personalAccountId), Option.isSome(workspaceAccountId)),
        (authType): readonly [string, ComposioToolkitConnection] => [
          toolkit,
          { toolkit, authType, personalAccountId, workspaceAccountId },
        ],
      );
    }),
  );
};

export const readComposioConnections = Effect.fn("connectedTools.connections.read")(function* (
  actor: ConnectedToolsSearchActor,
) {
  const personalAccounts = Effect.if(actor.personalConnections !== false, {
    onTrue: () =>
      readScopeAccounts({ actor, scope: "personal" }).pipe(
        Effect.map((accounts) =>
          Option.match(allowedPersonalToolkits(actor), {
            onNone: () => accounts,
            onSome: (toolkits) =>
              Array.filter(accounts, (account) => HashSet.has(toolkits, account.toolkit)),
          }),
        ),
      ),
    onFalse: () => Effect.succeed(Array.empty<ScopeAccount>()),
  });
  const workspaceAccounts = readScopeAccounts({ actor, scope: "workspace" });

  const [personal, workspace] = yield* Effect.all([personalAccounts, workspaceAccounts], {
    concurrency: 2,
  });

  return buildComposioConnections({ personal, workspace });
});
