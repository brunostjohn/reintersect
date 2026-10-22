import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { RefreshReferenceContextsDefinition } from "#jobDefinitions/refreshReferenceContexts";
import { implementJob } from "#lib/jobs/index";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { REFERENCE_RECORD_SELECT, referenceRecordRevision } from "#referenceContext/load";

const REFERENCE_CONTEXTS_REFRESH_LIMIT = 50;

export const RefreshReferenceContexts = implementJob(RefreshReferenceContextsDefinition, {
  run: Effect.fn("jobs.refreshReferenceContexts")(function* ({ externalRef, organizationId }) {
    const db = yield* PrismaService;
    const scheduling = yield* ConnectorScheduling;

    const record = yield* db.connectorResource
      .findUnique({
        where: { organizationId_externalRef: { organizationId, externalRef } },
        select: REFERENCE_RECORD_SELECT,
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(record)) return;

    const currentRevision = referenceRecordRevision(record.value);
    const stale = yield* db.referenceContext.findMany({
      where: {
        organizationId,
        externalRef,
        OR: [
          { status: "pending" },
          { recordRevision: null },
          { recordRevision: { not: currentRevision } },
        ],
      },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: REFERENCE_CONTEXTS_REFRESH_LIMIT,
      select: { postId: true, commentId: true },
    });

    yield* Effect.annotateCurrentSpan({ "reference_context.requeued": stale.length });
    yield* Effect.forEach(
      stale,
      ({ commentId, postId }) =>
        scheduling.scheduleReferenceContext({ commentId, externalRef, postId }),
      { discard: true },
    );
  }),
});
