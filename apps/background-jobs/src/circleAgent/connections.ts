import type {
  ConnectedToolsSearchActor,
  PersonalAllowlistEntry,
} from "@reintersect/effect/services";
import type { TurnUser } from "#ai/agentTurnContext";
import { PrismaService } from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { IntegrationProviderSchema } from "@reintersect/effect/schema";
import { Integrations, WorkspaceIntegrations } from "@reintersect/effect/services";
import { Array, Duration, Effect, Option, pipe } from "effect";
import { refreshIntegrations } from "#ai/agentTurnContext";
import { CONNECTED_TOOL_NAMES, makeConnectedTools } from "#ai/connectedTools/index";
import { integrationsEnabled } from "#ai/tools/integrations/flag";

export const CONNECTIONS_LOAD_TIMEOUT = Duration.seconds(4);

export const CIRCLE_AGENT_CONNECTION_TOOL_NAMES = CONNECTED_TOOL_NAMES;

interface LoadCircleAgentConnectionsOptions {
  readonly user: TurnUser;
  readonly connectedCircle: boolean;
}

const refreshConnections = ({ user, connectedCircle }: LoadCircleAgentConnectionsOptions) =>
  Effect.if(connectedCircle, {
    onTrue: () =>
      Effect.flatMap(WorkspaceIntegrations, (workspaceIntegrations) =>
        workspaceIntegrations.ensureFreshForOrg({ orgId: user.orgId }),
      ).pipe(Effect.asVoid),
    onFalse: () => refreshIntegrations(user),
  });

export const loadCircleAgentConnections = Effect.fn("circleAgent.loadConnections")(function* ({
  user,
  connectedCircle,
}: LoadCircleAgentConnectionsOptions) {
  return yield* refreshConnections({ user, connectedCircle }).pipe(
    Effect.timeout(CONNECTIONS_LOAD_TIMEOUT),
    Effect.zipRight(integrationsEnabled(user)),
    Effect.flatMap((mcpConnectors) =>
      makeConnectedTools({
        actor: user,
        agentKind: "circle_agent",
        conversationId: Option.none(),
        codingToolsActive: true,
        host: "agent",
        mode: "unattended",
        personalConnections: !connectedCircle,
        mcpConnectors,
      }),
    ),
    Effect.asSome,
    Effect.catchAll((error) =>
      Effect.logWarning("Continuing the circle agent turn without connections", {
        memberId: user.memberId,
        organizationId: user.orgId,
        connectedCircle,
        errorTag: error._tag,
      }).pipe(Effect.as(Option.none())),
    ),
  );
});

export interface LoadUnpromptedConnectionsOptions {
  readonly organizationId: string;
  readonly connectionMemberId: Option.Option<string>;
}

interface UnpromptedReader {
  readonly user: TurnUser;
  readonly personal: boolean;
  readonly allowlist: ReadonlyArray<PersonalAllowlistEntry>;
}

interface ConnectionMemberOptions {
  readonly organizationId: string;
  readonly memberId: string;
}

const workspaceReader = (organizationId: string) => ({
  user: circleAgentReader({ orgId: organizationId }),
  personal: false,
  allowlist: Array.empty<PersonalAllowlistEntry>(),
});

const connectionMemberReader = Effect.fn("circleAgent.unpromptedConnectionMember")(function* ({
  organizationId,
  memberId,
}: ConnectionMemberOptions) {
  const db = yield* PrismaService;

  const [member, grants] = yield* Effect.all(
    [
      db.member.findFirst({
        where: { id: memberId, organizationId, deactivated: false },
        select: { userId: true },
      }),
      db.memberProactiveReadGrant.findMany({
        where: { memberId, organizationId, enabled: true },
        select: { source: true, key: true },
      }),
    ],
    { concurrency: 2 },
  );

  const found = Option.fromNullable(member);

  if (Option.isNone(found)) {
    yield* Effect.logWarning("Reading only workspace connections, the connection member is gone", {
      memberId,
      organizationId,
    });

    return workspaceReader(organizationId);
  }

  return {
    user: { memberId, userId: found.value.userId, orgId: organizationId },
    personal: true,
    allowlist: grants,
  };
});

const unpromptedReader = ({
  organizationId,
  connectionMemberId,
}: LoadUnpromptedConnectionsOptions) =>
  Effect.transposeMapOption(connectionMemberId, (memberId) =>
    connectionMemberReader({ organizationId, memberId }),
  ).pipe(Effect.map(Option.getOrElse(() => workspaceReader(organizationId))));

const refreshUnpromptedConnections = ({ user, personal, allowlist }: UnpromptedReader) => {
  const providers = pipe(
    allowlist,
    Array.filter(({ source }) => source === "integration"),
    Array.filterMap(({ key }) =>
      Array.findFirst(
        IntegrationProviderSchema.literals,
        (provider) => provider.toLowerCase() === key.trim().toLowerCase(),
      ),
    ),
  );
  const workspace = Effect.flatMap(WorkspaceIntegrations, (workspaceIntegrations) =>
    workspaceIntegrations.ensureFreshForOrg({ orgId: user.orgId }),
  );
  const member = Effect.when(
    Effect.flatMap(Integrations, (integrations) =>
      integrations.ensureFreshForMember({ memberId: user.memberId, providers }),
    ),
    () => personal && Array.isNonEmptyReadonlyArray(providers),
  );

  return Effect.all([workspace, member], { concurrency: "unbounded", discard: true });
};

export const loadUnpromptedConnections = Effect.fn("circleAgent.loadUnpromptedConnections")(
  (options: LoadUnpromptedConnectionsOptions) =>
    unpromptedReader(options).pipe(
      Effect.tap((reader) =>
        Effect.annotateCurrentSpan({
          "circle_agent.connection_member": reader.personal,
          "circle_agent.read_grants": reader.allowlist.length,
        }),
      ),
      Effect.tap((reader) =>
        refreshUnpromptedConnections(reader).pipe(Effect.timeout(CONNECTIONS_LOAD_TIMEOUT)),
      ),
      Effect.flatMap((reader) =>
        Effect.if(reader.personal, {
          onTrue: () => integrationsEnabled(reader.user),
          onFalse: () => Effect.succeed(false),
        }).pipe(
          Effect.flatMap((mcpConnectors) =>
            makeConnectedTools({
              actor: reader.user,
              agentKind: "circle_agent",
              conversationId: Option.none(),
              codingToolsActive: true,
              host: "agent",
              mode: "unattended",
              personalConnections: reader.personal,
              personalAllowlist: Option.some(reader.allowlist),
              readOnly: true,
              mcpConnectors,
            }),
          ),
        ),
      ),
      Effect.asSome,
      Effect.catchAll((error) =>
        Effect.logWarning("Continuing the circle agent turn without connections", {
          organizationId: options.organizationId,
          connectionMemberId: Option.getOrNull(options.connectionMemberId),
          errorTag: error._tag,
        }).pipe(Effect.as(Option.none())),
      ),
    ),
);

const readerActor = ({
  user,
  personal,
  allowlist,
}: UnpromptedReader): ConnectedToolsSearchActor => ({
  ...user,
  personalConnections: personal,
  personalAllowlist: Option.some(allowlist),
  readOnly: true,
});

export const unpromptedConnectionActor = Effect.fn("circleAgent.unpromptedConnectionActor")(
  (options: LoadUnpromptedConnectionsOptions) =>
    unpromptedReader(options).pipe(
      Effect.map(readerActor),
      Effect.catchAll((error) =>
        Effect.logWarning(
          "Classifying connected tools as the workspace, the member is unreadable",
          {
            organizationId: options.organizationId,
            errorTag: error._tag,
          },
        ).pipe(Effect.as(readerActor(workspaceReader(options.organizationId)))),
      ),
    ),
);
