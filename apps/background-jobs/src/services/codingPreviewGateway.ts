import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { PREVIEW_GATEWAY_PORT } from "@reintersect/effect/previewUrls";
import { Duration, Effect, Schedule } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import {
  PREVIEW_CADDY_CONFIG_PATH,
  PREVIEW_CADDY_CONFIGURATION,
  PREVIEW_CADDY_PATH,
  PREVIEW_CADDY_SHA256,
  PREVIEW_CADDY_VERSION,
} from "./codingPreviewGatewayConfiguration";
import { ensureCodingPreviewSecret } from "./codingPreviewSecret";
import { shellQuote } from "./codingWorkspaceHelpers";

const gatewayAnswers = `test "$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 2 http://127.0.0.1:${PREVIEW_GATEWAY_PORT}/)" = 403`;

interface EnsurePreviewGatewayOptions {
  readonly sandboxId: string;
  readonly wrapper: VercelSandboxInstance;
}

export const ensurePreviewGateway = Effect.fn("codingPreview.ensureGateway")(function* ({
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

  const installed = yield* wrapper.executeCommand({
    command: `test -x ${shellQuote(PREVIEW_CADDY_PATH)} || { curl --fail --silent --show-error --location https://github.com/caddyserver/caddy/releases/download/v${PREVIEW_CADDY_VERSION}/caddy_${PREVIEW_CADDY_VERSION}_linux_amd64.tar.gz --output /tmp/reintersect-caddy.tar.gz && printf '%s  %s\\n' ${shellQuote(PREVIEW_CADDY_SHA256)} /tmp/reintersect-caddy.tar.gz | sha256sum --check --status && tar -xzf /tmp/reintersect-caddy.tar.gz -C /tmp caddy && install -m 700 /tmp/caddy ${shellQuote(PREVIEW_CADDY_PATH)}; }`,
    timeoutMs: 120_000,
  });
  if (installed.exitCode !== 0) {
    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "The managed preview gateway could not be installed.",
      suggestedRecovery: "Try StartPreview again after checking sandbox network access.",
    });
  }
  yield* wrapper.writeFile({
    path: PREVIEW_CADDY_CONFIG_PATH,
    content: PREVIEW_CADDY_CONFIGURATION,
    mode: 0o600,
  });
  yield* wrapper.startCommand({
    command: PREVIEW_CADDY_PATH,
    args: ["run", "--config", PREVIEW_CADDY_CONFIG_PATH, "--adapter", "caddyfile"],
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
