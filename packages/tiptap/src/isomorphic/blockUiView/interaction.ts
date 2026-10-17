import type {
  DispatchFailureReason,
  DispatchOutcome,
  IntegrationBlockMode,
  IntegrationBlockView,
} from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Schema } from "effect";
import { HttpsUrlSchema } from "#isomorphic/blockUi/index.ts";

export interface ResolveInteractionOptions {
  readonly mode: IntegrationBlockMode;
  readonly block: IntegrationBlockView | undefined;
  readonly hasActions: boolean;
  readonly mutationsEnabled: boolean;
}

export interface HostModeOptions {
  readonly mutationsEnabled: boolean;
  readonly editing: boolean;
  readonly readOnly: boolean;
}

export interface StaleRefreshOptions {
  readonly staleAfter: number;
  readonly now: number;
  readonly refresh: () => void;
}

const STATIC: IntegrationBlockMode = { kind: "static" };

const INTERACTIVE: IntegrationBlockMode = { kind: "interactive" };

const MAX_TIMER_DELAY_MS = 2_147_483_647;

const FAILURE_TEXT: { readonly [Reason in DispatchFailureReason]: () => string } = {
  stale: m.integration_blocks_interactive_dispatch_stale,
  closed: m.integration_blocks_interactive_dispatch_closed,
  forbidden: m.integration_blocks_interactive_dispatch_forbidden,
  unavailable: m.integration_blocks_interactive_dispatch_unavailable,
  uninstalled: m.integration_blocks_interactive_dispatch_uninstalled,
  failed: m.integration_blocks_interactive_dispatch_failed,
};

const resolveInteractive = ({ block, hasActions, mutationsEnabled }: ResolveInteractionOptions) => {
  if (block?.final) {
    return {
      kind: "cannot-act",
      reason: m.integration_blocks_interactive_reason_closed(),
    } as const;
  }
  if (!(block && hasActions && mutationsEnabled)) {
    return {
      kind: "cannot-act",
      reason: m.integration_blocks_interactive_reason_read_only(),
    } as const;
  }
  return INTERACTIVE;
};

export const resolveInteraction = (options: ResolveInteractionOptions): IntegrationBlockMode =>
  options.mode.kind === "interactive" ? resolveInteractive(options) : options.mode;

const isHttpsUrl = Schema.is(HttpsUrlSchema);

export const requestedUrlOf = (outcome: DispatchOutcome) =>
  outcome.status === "completed" && isHttpsUrl(outcome.openUrl) ? outcome.openUrl : undefined;

export const hostModeOf = ({ mutationsEnabled, editing, readOnly }: HostModeOptions) => {
  if (!mutationsEnabled || readOnly) return STATIC;
  if (!editing) return INTERACTIVE;

  return { kind: "cannot-act", reason: m.integration_blocks_reason_editing() } as const;
};

export const dispatchFailureText = (reason: DispatchFailureReason) => FAILURE_TEXT[reason]();

export const scheduleStaleRefresh = ({ staleAfter, now, refresh }: StaleRefreshOptions) => {
  const delay = Math.max(0, staleAfter - now);

  if (delay > MAX_TIMER_DELAY_MS) return undefined;

  const timer = setTimeout(refresh, delay);

  return () => clearTimeout(timer);
};
