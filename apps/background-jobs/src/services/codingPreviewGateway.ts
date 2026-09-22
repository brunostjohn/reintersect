import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { SandboxImageManifest } from "#services/codingSandboxImage";
import { PrismaService } from "@reintersect/database";
import { PREVIEW_GATEWAY_PORT } from "@reintersect/effect/previewUrls";
import { Duration, Effect, Schedule } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { ensureCodingPreviewSecret } from "./codingPreviewSecret";

const gatewayAnswers = `test "$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 2 http://127.0.0.1:${PREVIEW_GATEWAY_PORT}/)" = 403`;

interface EnsurePreviewGatewayOptions {
  readonly image: SandboxImageManifest;
  readonly sandboxId: string;
  readonly wrapper: VercelSandboxInstance;
}

export const ensurePreviewGateway = Effect.fn("codingPreview.ensureGateway")(function* ({
  image,
  sandboxId,
  wrapper,
}: EnsurePreviewGatewayOptions) {
  const db = yield* PrismaService;
  yield* ensureCodingPreviewSecret(sandboxId);
  const secret = yield* db.memberAgentConversationCodingSandboxSecret.findUniqueOrThrow({
    where: { sandboxId },
    select: { ingressSecret: true },
  });
  yield* wrapper.updatePorts([PREVIEW_GATEWAY_PORT]);
  const probe = yield* wrapper.executeCommand({ command: gatewayAnswers });

  if (probe.exitCode === 0) return;

  yield* wrapper.startCommand({
    command: image.caddyPath,
    args: ["run", "--config", image.runtime.previewCaddyfile, "--adapter", "caddyfile"],
    environment: { REINTERSECT_PREVIEW_SECRET: secret.ingressSecret },
    ownership: "background",
  });
  yield* wrapper.executeCommand({ command: gatewayAnswers }).pipe(
    Effect.filterOrFail(
      ({ exitCode }) => exitCode === 0,
      () =>
        new CodingActionableError({
          code: "PREVIEW_UNAVAILABLE",
          message: "The managed preview gateway did not become ready.",
          suggestedRecovery: "Retry StartPreview. The app command remains running.",
        }),
    ),
    Effect.retry(
      Schedule.intersect(Schedule.spaced(Duration.millis(250)), Schedule.recurs(8)).pipe(
        Schedule.jittered,
      ),
    ),
  );
});
