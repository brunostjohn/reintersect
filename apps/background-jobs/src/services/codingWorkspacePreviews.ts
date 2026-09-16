import type { StartPreviewParameters } from "#ai/tools/coding/previewSchemas";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  createPreviewHostname,
  PREVIEW_GATEWAY_PORT,
  PREVIEW_IDLE_LEASE_MS,
  PREVIEW_MAX_SESSION_MS,
} from "@reintersect/effect/previewUrls";
import { CurrentUser } from "@reintersect/effect/services";
import { Clock, Effect, type Schema } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { ensurePreviewGateway } from "./codingPreviewGateway";
import { previewReady } from "./codingPreviewReadiness";
import {
  capturePreviewOutcome,
  previewPublicConfiguration,
  previewSummary,
} from "./codingPreviewRegistry";
import { resolvePreviewTarget } from "./codingPreviewTarget";

export const startPreview = Effect.fn("codingPreview.start")(function* (
  options: Schema.Struct.Type<typeof StartPreviewParameters>,
) {
  const db = yield* PrismaService;
  const user = yield* CurrentUser;

  const config = yield* previewPublicConfiguration;
  if (config.root === "")
    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "Preview URLs are not configured in this environment.",
      suggestedRecovery: "Ask a workspace administrator to enable preview URLs.",
    });

  const target = yield* resolvePreviewTarget(options);
  const organization = yield* db.organization.findUniqueOrThrow({
    where: { id: user.orgId },
    select: { slug: true, name: true },
  });
  const id = createId();
  const repositoryId = target.repository?.id ?? null;
  const preview = yield* db.memberAgentConversationCodingPreview.upsert({
    where: { sandboxId_port: { sandboxId: target.sandboxId, port: options.port } },
    create: {
      id,
      sandboxId: target.sandboxId,
      repositoryId,
      port: options.port,
      protocol: options.protocol,
      name: options.name,
      hostname: createPreviewHostname({
        port: options.port,
        branch: target.repository?.branchName ?? target.repository?.defaultBranch ?? "sandbox",
        workspace: organization.slug ?? organization.name,
        shortId: id.slice(0, 12),
        root: config.root,
      }),
      state: "WaitingForServer",
    },
    update: {},
    include: { repository: { select: { githubRepositoryId: true } } },
  });
  if (preview.repositoryId !== null && preview.repositoryId !== repositoryId)
    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "That port is already reserved for another app in this conversation.",
      suggestedRecovery: "Use another app port, or reuse the preview with its owning app.",
    });

  if (target.running === null)
    return previewSummary({
      preview,
      publicPort: config.publicPort,
      repositoryId: preview.repository?.githubRepositoryId,
    });

  const { running } = target;
  const session = yield* target.wrapper.runtimeSession;
  if (
    running.vercelSessionId !== session.id ||
    running.mode !== "Background" ||
    running.state !== "Running"
  ) {
    yield* capturePreviewOutcome({ event: "agent_coding_preview_activation_failed", preview });
    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "A preview requires a running background command from this sandbox session.",
      suggestedRecovery:
        "Launch the app using StartCommand, then pass its commandId to StartPreview.",
    });
  }
  const ready = yield* previewReady({
    wrapper: target.wrapper,
    port: options.port,
    protocol: options.protocol,
  });
  const attachment = {
    repositoryId,
    commandId: running.id,
    name: options.name,
    protocol: options.protocol,
    runtimeSessionId: session.id,
  };

  if (!ready) {
    const waiting = yield* db.memberAgentConversationCodingPreview.update({
      where: { id: preview.id },
      data: { ...attachment, state: "WaitingForServer" },
    });

    return previewSummary({
      preview: waiting,
      publicPort: config.publicPort,
      repositoryId: target.repository?.githubRepositoryId,
    });
  }

  yield* ensurePreviewGateway({ sandboxId: target.sandboxId, wrapper: target.wrapper }).pipe(
    Effect.onError(() =>
      capturePreviewOutcome({ event: "agent_coding_preview_activation_failed", preview }),
    ),
  );
  const now = yield* Clock.currentTimeMillis;
  const maximum = session.createdAt.getTime() + PREVIEW_MAX_SESSION_MS;
  if (now >= maximum) {
    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "This sandbox session reached its eight-hour preview limit.",
      suggestedRecovery:
        "Start a fresh sandbox session and restart the app to reuse this preview URL.",
    });
  }
  const idleUntil = new Date(Math.min(now + PREVIEW_IDLE_LEASE_MS, maximum));
  yield* target.wrapper.extendTimeout(idleUntil.getTime() - now);
  const origin = yield* target.wrapper.domain(PREVIEW_GATEWAY_PORT);
  const leased = yield* db.memberAgentConversationCodingSandbox.updateMany({
    where: { id: target.sandboxId, runtimeSessionId: session.id, state: "Running" },
    data: {
      previewIdleUntil: idleUntil,
      previewMaxUntil: new Date(maximum),
      previewGatewayOrigin: origin,
    },
  });
  if (leased.count !== 1) {
    yield* capturePreviewOutcome({ event: "agent_coding_preview_activation_failed", preview });
    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "The sandbox stopped before the preview could be activated.",
      suggestedRecovery: "Restart the app through StartCommand before publishing its preview.",
    });
  }

  const active = yield* db.memberAgentConversationCodingPreview.update({
    where: { id: preview.id },
    data: { ...attachment, state: "Active" },
  });
  yield* capturePreviewOutcome({ event: "agent_coding_preview_activated", preview: active }).pipe(
    Effect.when(() => preview.state !== "Active"),
  );

  return previewSummary({
    preview: active,
    publicPort: config.publicPort,
    repositoryId: target.repository?.githubRepositoryId,
  });
});
