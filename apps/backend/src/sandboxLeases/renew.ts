import type { RenewSandboxLeaseOptions, SandboxLeaseKind } from "#sandboxLeases/types";
import { PrismaService } from "@reintersect/database";
import {
  TERMINAL_IDLE_LEASE_MS,
  TERMINAL_LEASE_REAUTHORIZE_MS,
} from "@reintersect/effect/codingTerminal";
import { PREVIEW_IDLE_LEASE_MS, PREVIEW_REAUTHORIZE_MS } from "@reintersect/effect/previewUrls";
import { VercelSandbox } from "@reintersect/effect/services";
import { Clock, Effect, Match, Option } from "effect";

interface LeaseRow {
  readonly previewIdleUntil: Date | null;
  readonly terminalIdleUntil: Date | null;
}

const leaseColumn = Match.type<SandboxLeaseKind>().pipe(
  Match.when("preview", () => ({
    idleLeaseMs: PREVIEW_IDLE_LEASE_MS,
    reauthorizeMs: PREVIEW_REAUTHORIZE_MS,
    claimable: (idleUntil: Date | null, now: Date) => ({
      previewIdleUntil: { equals: idleUntil, gt: now },
    }),
    live: (now: Date) => ({ previewIdleUntil: { gt: now } }),
    field: (previewIdleUntil: Date | null) => ({ previewIdleUntil }),
    read: ({ previewIdleUntil }: LeaseRow) => previewIdleUntil,
  })),
  Match.when("terminal", () => ({
    idleLeaseMs: TERMINAL_IDLE_LEASE_MS,
    reauthorizeMs: TERMINAL_LEASE_REAUTHORIZE_MS,
    claimable: (idleUntil: Date | null) => ({ terminalIdleUntil: { equals: idleUntil } }),
    live: (now: Date) => ({ terminalIdleUntil: { gt: now } }),
    field: (terminalIdleUntil: Date | null) => ({ terminalIdleUntil }),
    read: ({ terminalIdleUntil }: LeaseRow) => terminalIdleUntil,
  })),
  Match.exhaustive,
);

export const renewSandboxLease = Effect.fn("sandboxLease.renew")(function* (
  options: RenewSandboxLeaseOptions,
) {
  const db = yield* PrismaService;
  const provider = yield* VercelSandbox;
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan("sandbox_lease.kind", options.kind);

  const column = leaseColumn(options.kind);
  const deadline = Math.min(now + column.idleLeaseMs, options.maxUntil.getTime());
  const fresh = Option.fromNullable(options.idleUntil).pipe(
    Option.map((idleUntil) => idleUntil.getTime()),
    Option.filter(
      (idleUntil) =>
        idleUntil >= deadline || idleUntil >= now + column.idleLeaseMs - column.reauthorizeMs,
    ),
  );

  if (Option.isSome(fresh)) return fresh.value;

  const updated = yield* db.memberAgentConversationCodingSandbox.updateMany({
    where: {
      id: options.sandboxId,
      state: "Running",
      runtimeSessionId: options.runtimeSessionId,
      ...column.claimable(options.idleUntil, new Date(now)),
      previewMaxUntil: { gt: new Date(now) },
    },
    data: column.field(new Date(deadline)),
  });

  if (updated.count !== 1) {
    const renewed = Option.fromNullable(
      yield* db.memberAgentConversationCodingSandbox.findFirst({
        where: {
          id: options.sandboxId,
          state: "Running",
          runtimeSessionId: options.runtimeSessionId,
          ...column.live(new Date(now)),
          previewMaxUntil: { gt: new Date(now) },
        },
        select: { previewIdleUntil: true, terminalIdleUntil: true, previewMaxUntil: true },
      }),
    );

    return Option.match(renewed, {
      onNone: () => null,
      onSome: (row) => {
        const idleUntil = column.read(row);

        return idleUntil === null || row.previewMaxUntil === null
          ? null
          : Math.min(idleUntil.getTime(), row.previewMaxUntil.getTime());
      },
    });
  }

  const releaseLease = db.memberAgentConversationCodingSandbox
    .updateMany({
      where: { id: options.sandboxId, ...column.field(new Date(deadline)) },
      data: column.field(options.idleUntil),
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
