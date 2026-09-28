import type {
  BeginConnectionPayload,
  ConnectionScope,
  ConnectionStatus,
} from "@reintersect/backend/schema";
import { ConnectionError } from "@reintersect/backend/client";
import { m } from "@reintersect/copy/messages";
import { integrationProviderFromSlug } from "@reintersect/effect/schema";
import { createMutation, createQuery } from "@tanstack/svelte-query";
import { Effect, Option } from "effect";
import { untrack } from "svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { providerHref } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";
import { gotoWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
import { ConnectionsRPCClient, eq } from "$lib/effect";
import { isSettledStatus } from "./connectionStatus";
import { CONNECTION_POLL_INTERVAL_MS, connectionPollQueryKey } from "./connectionsQueries";

export type ConnectionFlowOutcome =
  | {
      readonly kind: "connected";
      readonly connectedAccountId: string;
      readonly scope: ConnectionScope;
    }
  | { readonly kind: "failed"; readonly status: ConnectionStatus }
  | { readonly kind: "timedOut" };

export type ConnectionStart =
  | { readonly ok: true; readonly connectedAccountId: string }
  | { readonly ok: true; readonly handedOffToProvider: true }
  | { readonly ok: false; readonly reason: string | null; readonly isTerminal: boolean };

const readRpcFailure = (error: unknown) =>
  error instanceof Error && "failure" in error ? error.failure : error;

const describeStartFailure = (error: unknown) => {
  const failure = readRpcFailure(error);

  if (!(failure instanceof ConnectionError))
    return { reason: null as string | null, isTerminal: false };

  return failure.cause._tag === "ConnectionNotConnectableCause"
    ? { reason: failure.cause.reason, isTerminal: true }
    : { reason: failure.message, isTerminal: false };
};

export interface ConnectionFlowOptions {
  readonly timeoutMs?: number;
  readonly onSettled: (outcome: ConnectionFlowOutcome) => void;
}

interface PendingConnection {
  readonly connectedAccountId: string;
  readonly scope: ConnectionScope;
}

export class ConnectionFlow {
  #pending = $state<PendingConnection | null>(null);
  #redirectUrl = $state<string | null>(null);
  #isStarting = $state(false);
  #deadline: ReturnType<typeof setTimeout> | null = null;

  readonly #beginMutation;
  readonly #pollQuery;
  readonly #timeoutMs;
  readonly #onSettled;

  constructor({ timeoutMs, onSettled }: ConnectionFlowOptions) {
    const auth = useAuthContext();

    this.#timeoutMs = timeoutMs;
    this.#onSettled = onSettled;

    this.#beginMutation = createMutation(() =>
      eq.mutationOptions({
        mutationFn: Effect.fnUntraced(function* (options: BeginConnectionPayload) {
          const client = yield* ConnectionsRPCClient;

          return yield* client.BeginConnection(options);
        }),
      }),
    );

    const polledAccountId = () => this.#pending?.connectedAccountId ?? "";

    this.#pollQuery = createQuery(() =>
      eq.queryOptions({
        queryKey: connectionPollQueryKey(auth.memberId, polledAccountId()),
        enabled: polledAccountId() !== "",
        refetchInterval: CONNECTION_POLL_INTERVAL_MS,
        gcTime: 0,
        queryFn: Effect.fnUntraced(function* () {
          const client = yield* ConnectionsRPCClient;

          return yield* client.PollConnection({ connectedAccountId: polledAccountId() });
        }),
      }),
    );

    $effect(() => {
      const status = this.#pollQuery.data?.status;

      if (status === undefined) return;

      untrack(() => {
        const pending = this.#pending;

        if (pending === null) return;

        if (status === "ACTIVE") {
          this.reset();
          this.#onSettled({
            kind: "connected",
            connectedAccountId: pending.connectedAccountId,
            scope: pending.scope,
          });

          return;
        }

        if (isSettledStatus(status)) {
          this.reset();
          this.#onSettled({ kind: "failed", status });
        }
      });
    });

    $effect(() => () => this.#clearDeadline());
  }

  #clearDeadline() {
    if (this.#deadline === null) return;

    clearTimeout(this.#deadline);
    this.#deadline = null;
  }

  #armDeadline() {
    this.#clearDeadline();

    if (this.#timeoutMs === undefined) return;

    this.#deadline = setTimeout(() => {
      this.reset();
      this.#onSettled({ kind: "timedOut" });
    }, this.#timeoutMs);
  }

  get isStarting() {
    return this.#isStarting;
  }

  get isWaiting() {
    return this.#pending !== null;
  }

  get pendingScope() {
    return this.#pending?.scope ?? null;
  }

  get redirectUrl() {
    return this.#redirectUrl;
  }

  reset() {
    this.#clearDeadline();
    this.#pending = null;
    this.#redirectUrl = null;
  }

  async begin(toolkitSlug: string, scope?: ConnectionScope): Promise<ConnectionStart> {
    this.reset();
    this.#isStarting = true;

    try {
      const workspaceProvider = integrationProviderFromSlug(toolkitSlug);

      if (scope === "workspace" && Option.isSome(workspaceProvider)) {
        gotoWithinSettings(providerHref(workspaceProvider.value));

        return { ok: true, handedOffToProvider: true };
      }

      const { connectedAccountId, redirectUrl, ownedProvider } =
        await this.#beginMutation.mutateAsync({ toolkitSlug, scope });

      if (ownedProvider !== null) {
        if (redirectUrl === null) {
          this.reset();

          return {
            ok: false,
            reason: m.connections_flow_no_authorization_url(),
            isTerminal: true,
          };
        }

        window.location.assign(redirectUrl);

        return { ok: true, handedOffToProvider: true };
      }

      if (connectedAccountId === null) {
        this.reset();

        return { ok: false, reason: m.connections_flow_no_connection_created(), isTerminal: true };
      }

      this.#pending = { connectedAccountId, scope: scope ?? "member" };
      this.#redirectUrl = redirectUrl;
      this.#armDeadline();

      if (redirectUrl !== null) window.open(redirectUrl, "_blank", "noopener,noreferrer");

      return { ok: true, connectedAccountId };
    } catch (error) {
      this.reset();

      return { ok: false, ...describeStartFailure(error) };
    } finally {
      this.#isStarting = false;
    }
  }
}
