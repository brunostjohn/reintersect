import type {
  AddMcpServerFailure,
  AddMcpServerProblem,
  McpToolsNotice,
  UpdateMcpToolsFailure,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Match, Option } from "effect";
import { rpcFailureOf } from "$lib/components/ui/settings/parts/organisation/integrations/integrationRpcFailure";

type FailureReason<Tag extends AddMcpServerFailure["_tag"]> = Extract<
  AddMcpServerFailure,
  { readonly _tag: Tag; readonly reason: string }
>["reason"];

const other = (line: string): AddMcpServerProblem => ({ _tag: "other", line });

const DISCOVERY_LINES = {
  ProtectedResourceMetadataMissing: m.mcp_connectors_add_discovery_missing,
  AuthorizationServerMissing: m.mcp_connectors_add_discovery_missing,
  AuthorizationServerMetadataMissing: m.mcp_connectors_add_discovery_missing,
  AuthorizationServerChanged: m.mcp_connectors_add_discovery_failed,
  ResourceMismatch: m.mcp_connectors_add_discovery_failed,
  IssuerMismatch: m.mcp_connectors_add_discovery_failed,
  PkceUnsupported: m.mcp_connectors_add_discovery_incompatible,
  AuthorizationCodeUnsupported: m.mcp_connectors_add_discovery_incompatible,
  InsecureEndpoint: m.mcp_connectors_add_discovery_insecure,
  BlockedAddress: m.mcp_connectors_add_discovery_blocked,
} satisfies Record<FailureReason<"McpOAuthDiscoveryError">, () => string>;

const REGISTRATION_PROBLEMS = {
  Unsupported: () => ({
    _tag: "needsClient",
    line: m.mcp_connectors_add_registration_needs_client(),
  }),
  StaticClientMissing: () => ({
    _tag: "needsClient",
    line: m.mcp_connectors_add_registration_needs_client(),
  }),
  Rejected: () => other(m.mcp_connectors_add_registration_rejected()),
  Unreachable: () => other(m.mcp_connectors_add_registration_unreachable()),
  Unreadable: () => other(m.mcp_connectors_add_failed()),
  Replaced: () => other(m.mcp_connectors_add_failed()),
} satisfies Record<FailureReason<"McpOAuthRegistrationError">, () => AddMcpServerProblem>;

export const addMcpServerProblemOf = (error: unknown) =>
  Option.match(rpcFailureOf<AddMcpServerFailure>(error), {
    onNone: () => other(m.mcp_connectors_add_failed()),
    onSome: (failure) =>
      Match.value(failure).pipe(
        Match.tag(
          "McpConnectorDuplicateError",
          ({ connectorId }): AddMcpServerProblem => ({
            _tag: "duplicate",
            connectorId,
            line: m.mcp_connectors_add_duplicate(),
          }),
        ),
        Match.tag("McpOAuthDiscoveryError", ({ reason }) => other(DISCOVERY_LINES[reason]())),
        Match.tag("McpOAuthRegistrationError", ({ reason }) => REGISTRATION_PROBLEMS[reason]()),
        Match.tag("AppsDisabledError", () => other(m.mcp_connectors_add_disabled())),
        Match.tag("UnauthorizedError", () => other(m.mcp_connectors_add_unauthorized())),
        Match.orElse(() => other(m.mcp_connectors_add_failed())),
      ),
  });

export const toolsNoticeOf = (error: unknown) =>
  rpcFailureOf<UpdateMcpToolsFailure>(error).pipe(
    Option.flatMap((failure) =>
      Match.value(failure).pipe(
        Match.tag("McpConnectorSnapshotChangedError", () => Option.some<McpToolsNotice>("changed")),
        Match.tag("McpConnectorToolUnknownError", () => Option.some<McpToolsNotice>("changed")),
        Match.tag("McpConnectorApprovalNotAllowedError", () =>
          Option.some<McpToolsNotice>("destructive"),
        ),
        Match.orElse(() => Option.none<McpToolsNotice>()),
      ),
    ),
  );
