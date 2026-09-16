import type { RenewPreviewLeaseOptions } from "#previews/types";
import { PrismaService } from "@reintersect/database";
import { PREVIEW_IDLE_LEASE_MS, PREVIEW_REAUTHORIZE_MS } from "@reintersect/effect/previewUrls";
import { VercelSandbox } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";

export const renewPreviewLease = Effect.fn("preview.renewLease")(function* (
  options: RenewPreviewLeaseOptions,
) {
  const db = yield* PrismaService;
  const provider = yield* VercelSandbox;
  const now = yield* Clock.currentTimeMillis;

  const deadline = Math.min(now + PREVIEW_IDLE_LEASE_MS, options.maxUntil.getTime());

  if (
    options.idleUntil.getTime() >= deadline ||
    options.idleUntil.getTime() >= now + PREVIEW_IDLE_LEASE_MS - PREVIEW_REAUTHORIZE_MS
  ) {
    return options.idleUntil.getTime();
  }

  const updated = yield* db.memberAgentConversationCodingSandbox.updateMany({
    where: {
      id: options.sandboxId,
      state: "Running",
      runtimeSessionId: options.runtimeSessionId,
      previewIdleUntil: { equals: options.idleUntil, gt: new Date(now) },
      previewMaxUntil: { gt: new Date(now) },
    },
    data: { previewIdleUntil: new Date(deadline) },
  });

  if (updated.count !== 1) {
    const renewed = Option.fromNullable(
      yield* db.memberAgentConversationCodingSandbox.findFirst({
        where: {
          id: options.sandboxId,
          state: "Running",
          runtimeSessionId: options.runtimeSessionId,
          previewIdleUntil: { gt: new Date(now) },
          previewMaxUntil: { gt: new Date(now) },
        },
        select: { previewIdleUntil: true, previewMaxUntil: true },
      }),
    );

    return Option.match(renewed, {
      onNone: () => null,
      onSome: ({ previewIdleUntil, previewMaxUntil }) =>
        previewIdleUntil === null || previewMaxUntil === null
          ? null
          : Math.min(previewIdleUntil.getTime(), previewMaxUntil.getTime()),
    });
  }

  const releaseLease = db.memberAgentConversationCodingSandbox
    .updateMany({
      where: { id: options.sandboxId, previewIdleUntil: new Date(deadline) },
      data: { previewIdleUntil: options.idleUntil },
    })
    .pipe(Effect.asVoid);
  const extended = yield* Effect.gen(function* () {
    const sandbox = yield* provider.getSandboxWithoutResume(options.sandboxName);
    const session = yield* sandbox.runtimeSession;

    if (session.id !== options.runtimeSessionId || session.status !== "running") return false;
    yield* sandbox.extendTimeout(deadline - now);

    return true;
  }).pipe(
    Effect.scoped,
    Effect.onError(() => releaseLease.pipe(Effect.orDie)),
  );

  if (!extended) {
    yield* releaseLease;
    return null;
  }

  return deadline;
});
