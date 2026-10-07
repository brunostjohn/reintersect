import type { ConnectViewGate, ConnectViewGatePurpose } from "@reintersect/effect/schema";
import type { ConnectViewTarget } from "#connect/viewContext";
import { AnalyticsService } from "@reintersect/effect/services";
import { verifyConnectKey } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Duration, Effect, Match, Option } from "effect";
import { consumeConnectBudget } from "#connect/rateLimit";
import { consumeInvalidViewKeyBudget, rejectInvalidViewKey } from "#connect/viewContext";
import { workspaceLogoUrl } from "#connect/workspace";
import { loadSignInLink, viewerSubject } from "./signInLink";

export const CONNECT_VIEW_GATE_RATE_LIMIT = 1200;

const CONNECT_VIEW_GATE_RATE_WINDOW = Duration.minutes(1);

export interface LoadViewGateOptions extends ConnectViewTarget {
  readonly purpose: ConnectViewGatePurpose;
}

export const loadViewGate = Effect.fn("connect.viewAuth.gate")(function* ({
  connectionId,
  key,
  purpose,
}: LoadViewGateOptions) {
  const analytics = yield* AnalyticsService;

  const link = yield* loadSignInLink(connectionId);

  if (Option.isNone(link)) return yield* rejectInvalidViewKey(connectionId);

  const { linkNonce, hostWorkspace, hostOrganizationId, chatPeer, ended } = link.value;
  const current = verifyConnectKey({ nonce: linkNonce, connectionId, key });

  yield* Effect.if(current, {
    onTrue: () =>
      consumeConnectBudget({
        key: `connect::view-gate::${connectionId}::${hashSecret(key)}`,
        limit: CONNECT_VIEW_GATE_RATE_LIMIT,
        window: CONNECT_VIEW_GATE_RATE_WINDOW,
      }),
    onFalse: () => consumeInvalidViewKeyBudget(connectionId),
  });

  const hostWorkspaceLogoUrl = yield* workspaceLogoUrl(hostWorkspace.logo);

  yield* analytics
    .forSubject({ userId: viewerSubject({ connectionId, key }), orgId: hostOrganizationId })
    .capture("connect_view_gate_shown", {
      target_connection_id: connectionId,
      provider: chatPeer.provider,
    })
    .pipe(Effect.when(() => current && purpose === "page"));

  return {
    hostWorkspaceName: hostWorkspace.name,
    hostWorkspaceLogoUrl,
    provider: chatPeer.provider,
    state: Match.value({ current, ended }).pipe(
      Match.when({ current: false }, () => "rotated" as const),
      Match.when({ ended: true }, () => "ended" as const),
      Match.orElse(() => "open" as const),
    ),
  } satisfies ConnectViewGate;
});
