import type { Headers, Socket } from "@effect/platform";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { TERMINAL_CLOSE_CODES } from "@reintersect/effect/codingTerminal";
import type { Deferred, Effect, Option } from "effect";
import type { Paid } from "#middleware/paid/definition";
import { Schema } from "effect";

export class TerminalTabNotFoundError extends Schema.TaggedError<TerminalTabNotFoundError>()(
  "TerminalTabNotFoundError",
  { message: Schema.String },
) {}

export class TerminalSandboxUnavailableError extends Schema.TaggedError<TerminalSandboxUnavailableError>()(
  "TerminalSandboxUnavailableError",
  { reason: Schema.Literal("sandbox_missing", "sandbox_not_running") },
) {}

export class TerminalCapacityError extends Schema.TaggedError<TerminalCapacityError>()(
  "TerminalCapacityError",
  { message: Schema.String },
) {}

export class TerminalOriginRejectedError extends Schema.TaggedError<TerminalOriginRejectedError>()(
  "TerminalOriginRejectedError",
  { message: Schema.String },
) {}

export class TerminalClosed extends Schema.TaggedError<TerminalClosed>()("TerminalClosed", {
  code: Schema.Int,
  reason: Schema.String,
}) {}

export type TerminalCloseKey = keyof typeof TERMINAL_CLOSE_CODES;

export type TerminalTabRecord = Prisma.MemberAgentConversationPanelTabGetPayload<{
  include: {
    conversation: {
      include: {
        codingSandbox: { include: { repositories: { select: { localPath: true } } } };
      };
    };
  };
}>;

export interface TerminalRouteParams {
  readonly conversationId: string;
  readonly tabId: string;
}

export interface TerminalAdmission extends TerminalRouteParams {
  readonly memberId: string;
  readonly connectionId: string;
}

export interface TerminalRegistryEntry extends TerminalAdmission {
  readonly superseded: Deferred.Deferred<void>;
}

export interface TerminalTarget extends TerminalRouteParams {
  readonly connectionId: string;
  readonly sandboxId: string;
  readonly sandboxName: string;
  readonly runtimeSessionId: string;
  readonly cwd: string;
}

export interface TerminalOpenOptions {
  readonly socket: Socket.Socket;
  readonly actor: Paid;
  readonly headers: Headers.Headers;
  readonly params: TerminalRouteParams;
}

export interface TerminalBridgeOptions<E, R> {
  readonly socket: Socket.Socket;
  readonly actor: Paid;
  readonly target: TerminalTarget;
  readonly superseded: Deferred.Deferred<void>;
  readonly lookup: Effect.Effect<Option.Option<TerminalTabRecord>, E, R>;
}
