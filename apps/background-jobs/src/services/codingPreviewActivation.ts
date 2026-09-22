import type { MemberAgentConversationCodingPreview } from "@reintersect/database";
import type { PreviewTarget } from "./codingPreviewTarget";
import { PrismaService } from "@reintersect/database";
import {
  PREVIEW_GATEWAY_PORT,
  PREVIEW_IDLE_LEASE_MS,
  PREVIEW_MAX_SESSION_MS,
} from "@reintersect/effect/previewUrls";
import { Clock, Effect } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { ensurePreviewGateway } from "./codingPreviewGateway";
import { capturePreviewOutcome } from "./codingPreviewRegistry";

interface ActivatePreviewLeaseOptions {
  readonly target: PreviewTarget;
  readonly previews: ReadonlyArray<MemberAgentConversationCodingPreview>;
}

const captureActivationFailure = (previews: ReadonlyArray<MemberAgentConversationCodingPreview>) =>
  Effect.forEach(
    previews,
    (preview) =>
      capturePreviewOutcome({ event: "agent_coding_preview_activation_failed", preview }),
    { discard: true },
  );

export const activatePreviewLease = Effect.fn("codingPreview.activateLease")(function* ({
  target,
  previews,
}: ActivatePreviewLeaseOptions) {
  const db = yield* PrismaService;

  yield* ensurePreviewGateway({
    image: target.image,
    sandboxId: target.sandboxId,
    wrapper: target.wrapper,
  }).pipe(Effect.onError(() => captureActivationFailure(previews)));
  const now = yield* Clock.currentTimeMillis;
  const maximum = target.session.createdAt.getTime() + PREVIEW_MAX_SESSION_MS;
  if (now >= maximum)
    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "This sandbox session reached its eight-hour preview limit.",
      suggestedRecovery:
        "Start a fresh sandbox session and restart the app to reuse this preview URL.",
    });

  const idleUntil = new Date(Math.min(now + PREVIEW_IDLE_LEASE_MS, maximum));
  yield* target.wrapper.extendTimeout(idleUntil.getTime() - now);
  const origin = yield* target.wrapper.domain(PREVIEW_GATEWAY_PORT);
  const leased = yield* db.memberAgentConversationCodingSandbox.updateMany({
    where: { id: target.sandboxId, runtimeSessionId: target.session.id, state: "Running" },
    data: {
      previewIdleUntil: idleUntil,
      previewMaxUntil: new Date(maximum),
      previewGatewayOrigin: origin,
    },
  });

  if (leased.count !== 1) {
    yield* captureActivationFailure(previews);

    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "The sandbox stopped before the preview could be activated.",
      suggestedRecovery: "Restart the app through StartCommand before publishing its preview.",
    });
  }
});
