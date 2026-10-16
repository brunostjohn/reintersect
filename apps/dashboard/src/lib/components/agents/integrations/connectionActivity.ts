import type { ConnectionTarget } from "@reintersect/background-jobs/ai/clientTools";
import type { TranscriptPendingClientTool } from "@reintersect/database/agentTranscript";
import type { PartActivity, PartActivityIcon } from "$lib/components/agents/parts/activity";
import type { PartByType } from "$lib/components/agents/parts/types";
import type { ToolkitPresentation } from "$lib/components/connections/providerPresentation";
import { connectionTargetOf } from "@reintersect/background-jobs/ai/clientTools";
import { m } from "@reintersect/copy/messages";
import { Match, Option, pipe, Schema, String } from "effect";
import { ongoingLabel, settledLabel } from "$lib/components/agents/parts/sentence";
import { presentToolkit } from "$lib/components/connections/providerPresentation";

type ConnectionPart = PartByType<"tool-createConnection">;

type McpConnectionTarget = Extract<ConnectionTarget, { readonly kind: "mcp" }>;

export interface ConnectionToolkit {
  readonly slug: string;
  readonly name: string;
}

interface ConnectionTargetFacts {
  readonly slug: string | undefined;
  readonly mcp: boolean;
  readonly moreAccess: boolean;
}

const NO_TARGET: ConnectionTargetFacts = { slug: undefined, mcp: false, moreAccess: false };

const connectionTargetFacts = (part: ConnectionPart): ConnectionTargetFacts => {
  if (part.state === "input-streaming" || part.input === undefined) return NO_TARGET;

  return Match.value(connectionTargetOf(part.input)).pipe(
    Match.when({ kind: "mcp" }, ({ scope }) => ({
      slug: undefined,
      mcp: true,
      moreAccess: scope !== undefined,
    })),
    Match.when({ kind: "app" }, ({ toolkitSlug }) => ({
      slug: String.isNonEmpty(toolkitSlug) ? toolkitSlug : undefined,
      mcp: false,
      moreAccess: false,
    })),
    Match.exhaustive,
  );
};

interface ConnectionIconOptions {
  readonly mcp: boolean;
  readonly presentation: ToolkitPresentation;
  readonly toolkitSlug: string;
}

const connectionIcon = ({
  mcp,
  presentation,
  toolkitSlug,
}: ConnectionIconOptions): PartActivityIcon => {
  if (mcp) return { type: "connection" };
  if (presentation.kind === "webSearch") return { type: "search" };

  return { type: "toolkit", name: presentation.name, toolkitSlug };
};

export const getConnectionActivity = (
  part: ConnectionPart,
  toolkit: ConnectionToolkit | undefined,
): PartActivity => {
  const target = connectionTargetFacts(part);
  const toolkitSlug = toolkit?.slug ?? target.slug ?? "";
  const presentation = presentToolkit({
    slug: toolkitSlug,
    name: toolkit?.name ?? target.slug ?? m.common_labels_an_app(),
  });
  const toolkitName = presentation.name;
  const toolkitIcon = connectionIcon({ mcp: target.mcp, presentation, toolkitSlug });
  const requesting = ongoingLabel(
    target.moreAccess
      ? m.mcp_connectors_activity_requesting_more_access({ connectorName: toolkitName })
      : m.agents_activity_connection_requesting_access_to({ toolkitName }),
  );

  switch (part.state) {
    case "input-streaming":
      return {
        icon: { type: "connection" },
        label: ongoingLabel(m.agents_activity_connection_requesting_access()),
      };
    case "input-available":
    case "approval-requested":
    case "approval-responded":
      return { icon: toolkitIcon, label: requesting };
    case "output-error":
      return { icon: { type: "alert" }, label: m.agents_activity_connection_request_failed() };
    case "output-denied":
      return { icon: toolkitIcon, label: m.agents_activity_connection_declined({ toolkitName }) };
    case "output-available": {
      switch (part.output?.outcome) {
        case "connected":
          return {
            icon: toolkitIcon,
            label: target.moreAccess
              ? m.mcp_connectors_activity_granted_more_access({ connectorName: toolkitName })
              : m.agents_activity_connection_connected({ toolkitName }),
          };
        case "alreadyConnected":
          return {
            icon: toolkitIcon,
            label: m.agents_activity_connection_already_connected({ toolkitName }),
          };
        case "cancelled":
          return {
            icon: toolkitIcon,
            label: m.agents_activity_connection_declined({ toolkitName }),
          };
        case "failed": {
          const { reason } = part.output;

          if (target.mcp) {
            return {
              icon: toolkitIcon,
              label: m.mcp_connectors_activity_connect_failed({ connectorName: toolkitName }),
            };
          }

          return {
            icon: toolkitIcon,
            label: reason
              ? settledLabel(m.agents_activity_connection_failed({ toolkitName, reason }))
              : m.agents_activity_connection_request_failed(),
          };
        }
        default:
          return {
            icon: toolkitIcon,
            label: target.mcp
              ? m.mcp_connectors_activity_asked_for_access({ connectorName: toolkitName })
              : settledLabel(m.agents_activity_connection_requested_access_to({ toolkitName })),
          };
      }
    }
  }
};

export interface ConnectionNameLookups {
  readonly toolkitName?: (slug: string) => string | undefined;
  readonly connectorName?: (connectorId: string) => string | undefined;
}

const namedToolkit = (slug: string, name: string | undefined) =>
  Option.getOrUndefined(
    Option.map(
      Option.fromNullable(name),
      (resolved): ConnectionToolkit => ({
        slug,
        name: resolved,
      }),
    ),
  );

export const connectionToolkitOf = (
  part: ConnectionPart,
  { toolkitName, connectorName }: ConnectionNameLookups,
) => {
  if (part.state === "input-streaming" || part.input === undefined) return undefined;

  return Match.value(connectionTargetOf(part.input)).pipe(
    Match.when({ kind: "mcp" }, ({ connectorId }) =>
      namedToolkit("", connectorName?.(connectorId)),
    ),
    Match.when({ kind: "app" }, ({ toolkitSlug }) =>
      namedToolkit(toolkitSlug, toolkitName?.(toolkitSlug)),
    ),
    Match.exhaustive,
  );
};

const PendingConnectionInput = Schema.Struct({
  toolkitSlug: Schema.optional(Schema.String),
  connectorId: Schema.optional(Schema.String),
  scope: Schema.optional(Schema.String),
  purpose: Schema.optionalWith(Schema.String, { default: () => "" }),
});

const pendingConnectionTargetOf = (tool: TranscriptPendingClientTool | undefined) =>
  pipe(
    Option.fromNullable(tool),
    Option.filter(({ type }) => type === "tool-createConnection"),
    Option.flatMap(({ input }) => Schema.decodeUnknownOption(PendingConnectionInput)(input)),
    Option.map(connectionTargetOf),
  );

export const getPendingConnectionSlug = (tool: TranscriptPendingClientTool | undefined) =>
  pipe(
    pendingConnectionTargetOf(tool),
    Option.flatMap((target) =>
      target.kind === "app" ? Option.some(target.toolkitSlug) : Option.none(),
    ),
    Option.filter(String.isNonEmpty),
    Option.getOrUndefined,
  );

export const getPendingConnector = (tool: TranscriptPendingClientTool | undefined) =>
  pipe(
    pendingConnectionTargetOf(tool),
    Option.filter((target): target is McpConnectionTarget => target.kind === "mcp"),
    Option.getOrUndefined,
  );

export interface BlockedConnectionLineOptions {
  readonly tool: TranscriptPendingClientTool;
  readonly toolkitName: string | undefined;
  readonly connectorName?: string;
}

export const blockedConnectionLine = ({
  tool,
  toolkitName,
  connectorName,
}: BlockedConnectionLineOptions) =>
  Option.match(Option.fromNullable(getPendingConnector(tool)), {
    onNone: () => {
      const slug = getPendingConnectionSlug(tool);

      return {
        text: m.circles_run_needs_access({ app: toolkitName ?? slug ?? m.common_labels_an_app() }),
        key: `blocked:connection:${slug ?? ""}`,
      };
    },
    onSome: ({ connectorId, scope }) => {
      const name = connectorName ?? m.common_labels_an_app();

      return {
        text:
          scope === undefined
            ? m.circles_run_needs_access({ app: name })
            : m.mcp_connectors_run_needs_more_access({ connectorName: name }),
        key: `blocked:mcp:${connectorId}:${scope ?? ""}`,
      };
    },
  });
