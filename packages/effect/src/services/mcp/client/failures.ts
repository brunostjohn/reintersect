import type { McpTransportFailure, McpUnauthorizedReason } from "./errors";
import {
  InsufficientScopeError,
  ProtocolError,
  ProtocolErrorCode,
  SdkError,
  SdkErrorCode,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import { Array, Cause, Effect, Match, Option, Predicate } from "effect";
import { McpInsufficientScopeError } from "#services/mcp/oauth/errors";
import { isProgrammingDefect, requiredScopeOf } from "#services/mcp/oauth/sdk";
import { MCP_HEADER_MISMATCH_CODE, MCP_TOOL_NOT_FOUND_MESSAGE } from "./constants";
import {
  McpHeaderMismatchError,
  McpToolNotFoundError,
  McpTransportError,
  McpUnauthorizedError,
  McpUnsupportedProtocolVersionError,
} from "./errors";

const AUTHENTICATION_CODES: ReadonlyArray<string> = [
  SdkErrorCode.ClientHttpAuthentication,
  SdkErrorCode.ClientHttpForbidden,
];

const UNREACHABLE_CODES: ReadonlyArray<string> = [
  SdkErrorCode.ConnectionClosed,
  SdkErrorCode.SendFailed,
  SdkErrorCode.NotConnected,
  SdkErrorCode.ClientHttpFailedToOpenStream,
];

const UNAVAILABLE_TAGS = [
  "McpOAuthRefreshUnavailableError",
  "McpOAuthRefreshContendedError",
  "McpOAuthStorageError",
] as const;

const sdkFailure = (connectorId: string, error: SdkError) => {
  const transport = (reason: McpTransportFailure) => new McpTransportError({ connectorId, reason });

  return Match.value(error.code).pipe(
    Match.when(SdkErrorCode.RequestTimeout, () => transport("Timeout")),
    Match.when(
      SdkErrorCode.EraNegotiationFailed,
      () => new McpUnsupportedProtocolVersionError({ connectorId }),
    ),
    Match.when(
      (code) => AUTHENTICATION_CODES.includes(code),
      () => new McpUnauthorizedError({ connectorId, reason: "Rejected" }),
    ),
    Match.when(
      (code) => UNREACHABLE_CODES.includes(code),
      () => transport("Unreachable"),
    ),
    Match.orElse(() => transport("Protocol")),
  );
};

const protocolFailure = (connectorId: string, error: ProtocolError) =>
  Match.value(error.code).pipe(
    Match.when(
      ProtocolErrorCode.UnsupportedProtocolVersion,
      () => new McpUnsupportedProtocolVersionError({ connectorId }),
    ),
    Match.when(MCP_HEADER_MISMATCH_CODE, () => new McpHeaderMismatchError({ connectorId })),
    Match.orElse(() => new McpTransportError({ connectorId, reason: "Protocol" })),
  );

const mcpFailure = (connectorId: string) => (error: unknown) => {
  const unauthorized = (reason: McpUnauthorizedReason) =>
    new McpUnauthorizedError({ connectorId, reason });
  const transport = (reason: McpTransportFailure) => new McpTransportError({ connectorId, reason });

  return Match.value(error).pipe(
    Match.when(
      Match.instanceOf(InsufficientScopeError),
      (scoped) =>
        new McpInsufficientScopeError({
          connectorId,
          requiredScope: Option.getOrElse(requiredScopeOf(scoped), () => ""),
        }),
    ),
    Match.when(Predicate.isTagged("McpConnectionNotFoundError"), () =>
      unauthorized("NotConnected"),
    ),
    Match.when(Predicate.isTagged("McpConnectionReauthorizationRequiredError"), () =>
      unauthorized("Reauthorize"),
    ),
    Match.when(
      (candidate: unknown) =>
        Array.some(UNAVAILABLE_TAGS, (tag) => Predicate.isTagged(candidate, tag)),
      () => transport("Unavailable"),
    ),
    Match.when(Predicate.isTagged("McpResponseTooLargeError"), () => transport("TooLarge")),
    Match.when(Predicate.isTagged("LinkBlockedError"), () => transport("Blocked")),
    Match.when(Predicate.isTagged("LinkDnsError"), () => transport("Unreachable")),
    Match.when(Match.instanceOf(UnauthorizedError), () => unauthorized("Rejected")),
    Match.when(Match.instanceOf(SdkError), (failure) => sdkFailure(connectorId, failure)),
    Match.when(Match.instanceOf(ProtocolError), (failure) => protocolFailure(connectorId, failure)),
    Match.orElse(() => transport("Unreachable")),
  );
};

export interface ToolFailureOptions {
  readonly connectorId: string;
  readonly tool: string;
}

const toolFailure =
  ({ connectorId, tool }: ToolFailureOptions) =>
  (error: unknown) =>
    error instanceof ProtocolError && MCP_TOOL_NOT_FOUND_MESSAGE.test(error.message)
      ? new McpToolNotFoundError({ connectorId, tool })
      : mcpFailure(connectorId)(error);

const sdkCall = <A, E>(run: (signal: AbortSignal) => Promise<A>, classify: (error: unknown) => E) =>
  Effect.tryPromise({ try: run, catch: (error) => new Cause.UnknownException(error) }).pipe(
    Effect.catchIf(
      ({ error }) => isProgrammingDefect(error),
      ({ error }) => Effect.die(error),
    ),
    Effect.mapError(({ error }) => classify(error)),
  );

export const callMcpSdk = <A>(connectorId: string, run: (signal: AbortSignal) => Promise<A>) =>
  sdkCall(run, mcpFailure(connectorId));

export const callMcpTool = <A>(
  options: ToolFailureOptions,
  run: (signal: AbortSignal) => Promise<A>,
) => sdkCall(run, toolFailure(options));
