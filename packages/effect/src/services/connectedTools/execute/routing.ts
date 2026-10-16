import type { ComposioConnections } from "#services/connectedTools/catalogTypes";
import type { ComposioToolRef, ConnectedToolActor } from "#services/connectedTools/types";
import type { ComposioTarget } from "./types";
import { Either, Match, Option, Schema } from "effect";
import { internalToolkitSlug, publicToolkitSlug } from "#schema/integrations";
import { composioWorkspaceUserId } from "#services/integrations/composioSync";

const ConnectedToolAuthSchema = Schema.Literal("user", "workspace");

type ComposioRoute = Either.Either<ComposioTarget, string>;

const reject = (message: string): ComposioRoute => Either.left(message);

const accept = (target: ComposioTarget): ComposioRoute => Either.right(target);

interface ScopedAccounts {
  readonly personal: Option.Option<string>;
  readonly workspace: Option.Option<string>;
}

export interface RouteComposioItemOptions {
  readonly ref: ComposioToolRef;
  readonly actor: ConnectedToolActor;
  readonly auth: unknown;
  readonly connections: ComposioConnections;
}

const scopedAccountsOf = ({ ref, connections }: RouteComposioItemOptions): ScopedAccounts =>
  Option.match(
    Option.fromNullable(connections.get(internalToolkitSlug(ref.toolkit).toLowerCase())),
    {
      onNone: () => ({ personal: Option.none(), workspace: Option.none() }),
      onSome: ({ personalAccountId, workspaceAccountId }) => ({
        personal: personalAccountId,
        workspace: workspaceAccountId,
      }),
    },
  );

const personalTarget = (actor: ConnectedToolActor, accountId: string): ComposioTarget => ({
  scope: "personal",
  userId: actor.memberId,
  connectedAccountId: Option.some(accountId),
});

const workspaceTarget = (actor: ConnectedToolActor, accountId: string): ComposioTarget => ({
  scope: "workspace",
  userId: composioWorkspaceUserId(actor.orgId),
  connectedAccountId: Option.some(accountId),
});

export const noAuthRoute = (actor: ConnectedToolActor) =>
  accept({ scope: "no-auth", userId: actor.memberId, connectedAccountId: Option.none() });

export const notConnectedMessage = (toolkit: string) =>
  `The member has not connected "${toolkit}", so this tool did not run. Call createConnection with toolkitSlug "${toolkit}" and a purpose to ask them to connect it, then retry this tool once it reports connected.`;

const explicitRoute = (
  options: RouteComposioItemOptions,
  auth: typeof ConnectedToolAuthSchema.Type,
  scoped: ScopedAccounts,
) => {
  const { ref, actor } = options;

  return Match.value(auth).pipe(
    Match.when("workspace", () =>
      Option.match(scoped.workspace, {
        onNone: () =>
          reject(
            `"${ref.slug}" has no workspace-level connection, so auth: "workspace" cannot be used for it. Use auth: "user" or omit auth.`,
          ),
        onSome: (accountId) => accept(workspaceTarget(actor, accountId)),
      }),
    ),
    Match.when("user", () =>
      Option.match(scoped.personal, {
        onNone: () =>
          reject(
            Option.isSome(scoped.workspace)
              ? `"${ref.slug}" has no personal connection, so auth: "user" cannot be used for it. Use auth: "workspace" or omit auth.`
              : notConnectedMessage(publicToolkitSlug(ref.toolkit)),
          ),
        onSome: (accountId) => accept(personalTarget(actor, accountId)),
      }),
    ),
    Match.exhaustive,
  );
};

const inferredRoute = ({ ref, actor }: RouteComposioItemOptions, scoped: ScopedAccounts) => {
  const toolkit = publicToolkitSlug(ref.toolkit);

  return Match.value(scoped).pipe(
    Match.when(
      ({ personal, workspace }) => Option.isSome(personal) && Option.isSome(workspace),
      () =>
        reject(
          `Both a personal and a workspace connection exist for "${toolkit}". Re-issue this call with auth: "user" or auth: "workspace" on every tools[] item that uses "${toolkit}" tools.`,
        ),
    ),
    Match.when({ personal: Option.isSome }, ({ personal }) =>
      accept(personalTarget(actor, personal.value)),
    ),
    Match.when({ workspace: Option.isSome }, ({ workspace }) =>
      accept(workspaceTarget(actor, workspace.value)),
    ),
    Match.orElse(() => reject(notConnectedMessage(toolkit))),
  );
};

export const routeComposioItem = (options: RouteComposioItemOptions) => {
  const scoped = scopedAccountsOf(options);

  return Option.match(Option.fromNullable(options.auth), {
    onNone: () => inferredRoute(options, scoped),
    onSome: (auth) =>
      Option.match(Schema.decodeUnknownOption(ConnectedToolAuthSchema)(auth), {
        onNone: () =>
          reject(
            `auth must be "user" or "workspace", but this call passed ${String(JSON.stringify(auth))}.`,
          ),
        onSome: (valid) => explicitRoute(options, valid, scoped),
      }),
  });
};
