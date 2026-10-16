import type { ComposioToolRef, ConnectedToolActor } from "#services/connectedTools/types";
import type { ComposioTarget, ConnectionFailureReason } from "./types";
import { Effect, Option } from "effect";
import { internalToolkitSlug } from "#schema/integrations";
import { ConnectedToolExecuteCatalog } from "./catalogAccess";

export interface ReportConnectionFailureOptions {
  readonly ref: ComposioToolRef;
  readonly actor: ConnectedToolActor;
  readonly target: ComposioTarget;
  readonly reason: ConnectionFailureReason;
}

export const reportConnectionFailure = Effect.fn("connectedTools.execute.reportConnectionFailure")(
  function* ({ ref, actor, target, reason }: ReportConnectionFailureOptions) {
    const catalog = yield* ConnectedToolExecuteCatalog;

    const { scope } = target;

    yield* Effect.annotateCurrentSpan({
      "connected_tools.toolkit": ref.toolkit,
      "connected_tools.failure": reason,
    });

    if (scope === "no-auth") return;

    yield* Option.match(target.connectedAccountId, {
      onNone: () => Effect.void,
      onSome: (connectedAccountId) =>
        catalog.recordConnectionFailure({
          actor,
          toolkit: internalToolkitSlug(ref.toolkit).toLowerCase(),
          scope,
          connectedAccountId,
          reason,
        }),
    });
  },
);
