import type { PreviewPortRequest, StartPreviewParameters } from "#ai/tools/coding/previewSchemas";
import type { PreviewTarget } from "./codingPreviewTarget";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createPreviewHostname } from "@reintersect/effect/previewUrls";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, type Schema } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { activatePreviewLease } from "./codingPreviewActivation";
import { discoverPreviewPorts } from "./codingPreviewDiscovery";
import { previewReady } from "./codingPreviewReadiness";
import {
  capturePreviewOutcome,
  previewPublicConfiguration,
  previewSummary,
} from "./codingPreviewRegistry";
import { resolvePreviewTarget } from "./codingPreviewTarget";
import { warmPreviews } from "./codingPreviewWarm";

interface ReservePreviewOptions {
  readonly request: PreviewPortRequest;
  readonly target: PreviewTarget;
  readonly workspace: string;
  readonly root: string;
}

const reservePreview = Effect.fn("codingPreview.reserve")(function* ({
  request,
  target,
  workspace,
  root,
}: ReservePreviewOptions) {
  const db = yield* PrismaService;

  const id = createId();

  return yield* db.memberAgentConversationCodingPreview.upsert({
    where: { sandboxId_port: { sandboxId: target.sandboxId, port: request.port } },
    create: {
      id,
      sandboxId: target.sandboxId,
      repositoryId: target.repository?.id ?? null,
      port: request.port,
      protocol: request.protocol,
      name: request.name,
      hostname: createPreviewHostname({
        port: request.port,
        branch: target.repository?.branchName ?? target.repository?.defaultBranch ?? "sandbox",
        workspace,
        shortId: id.slice(0, 12),
        root,
      }),
      personalEnvironmentIncluded: target.personalEnvironmentIncluded,
      state: "WaitingForServer",
    },
    update: {},
  });
});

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

  const target = yield* resolvePreviewTarget(options.commandId);
  const requests =
    options.ports ??
    Array.map(
      yield* discoverPreviewPorts(target.wrapper),
      (port): PreviewPortRequest => ({ port, protocol: "http" }),
    );
  const organization = yield* db.organization.findUniqueOrThrow({
    where: { id: user.orgId },
    select: { slug: true, name: true },
  });
  const repositoryId = target.repository?.id ?? null;
  const reserved = yield* Effect.forEach(requests, (request) =>
    reservePreview({
      request,
      target,
      workspace: organization.slug ?? organization.name,
      root: config.root,
    }).pipe(Effect.map((preview) => ({ request, preview }))),
  );

  const conflicting = Array.some(
    reserved,
    ({ preview }) => preview.repositoryId !== null && preview.repositoryId !== repositoryId,
  );

  if (conflicting)
    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "That port is already reserved for another app in this conversation.",
      suggestedRecovery: "Use another app port, or reuse the preview with its owning app.",
    });

  const probed = yield* Effect.forEach(
    reserved,
    ({ request, preview }) =>
      previewReady({
        wrapper: target.wrapper,
        port: request.port,
        protocol: request.protocol,
      }).pipe(Effect.map((reason) => ({ request, preview, reason }))),
    { concurrency: 4 },
  );
  const ready = Array.filter(probed, ({ reason }) => Option.isNone(reason));

  yield* activatePreviewLease({
    target,
    previews: Array.map(ready, ({ preview }) => preview),
  }).pipe(Effect.when(() => ready.length > 0));

  const previews = yield* Effect.forEach(probed, ({ request, preview, reason }) =>
    Effect.gen(function* () {
      const updated = yield* db.memberAgentConversationCodingPreview.update({
        where: { id: preview.id },
        data: {
          repositoryId,
          protocol: request.protocol,
          name: request.name,
          runtimeSessionId: target.session.id,
          commandId: target.attributedCommand?.id,
          personalEnvironmentIncluded: target.personalEnvironmentIncluded,
          state: Option.isNone(reason) ? "Active" : "WaitingForServer",
        },
      });

      yield* capturePreviewOutcome({
        event: "agent_coding_preview_activated",
        preview: updated,
      }).pipe(Effect.when(() => Option.isNone(reason) && preview.state !== "Active"));

      return previewSummary({
        preview: updated,
        publicPort: config.publicPort,
        repositoryId: target.repository?.githubRepositoryId,
        reason: Option.getOrUndefined(reason),
      });
    }),
  );

  yield* warmPreviews({ wrapper: target.wrapper, previews });

  return previews;
});
