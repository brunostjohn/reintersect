import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { callMirrorDocumentId } from "@reintersect/effect/types";
import { Effect, Option } from "effect";
import { callsEnabled } from "#calls/flag";
import {
  type SyncCallMirrorPayload,
  SyncCallMirrorToMeilisearchDefinition,
} from "#jobDefinitions/meilisearch/syncCallMirrorToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { buildCallMirrorDocument, CALL_MIRROR_DOCUMENT_SELECT } from "./callMirrorDocuments";
import { INDEXABLE_CALL_WHERE } from "./callTranscriptDocuments";

export const syncCallMirrorToMeilisearch = Effect.fn("SyncCallMirrorToMeilisearchJob.run")(
  function* ({ mirrorId }: typeof SyncCallMirrorPayload.Type) {
    const db = yield* PrismaService;
    const meilisearch = yield* MeilisearchService;

    yield* Effect.annotateCurrentSpan("call_mirror.id", mirrorId);

    const found = yield* db.connectCallMirror
      .findFirst({
        where: { id: mirrorId, ...INDEXABLE_CALL_WHERE },
        select: CALL_MIRROR_DOCUMENT_SELECT,
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(found)) {
      const removed = yield* meilisearch.calls.deleteDocument(callMirrorDocumentId(mirrorId));

      return yield* meilisearch.waitForTask(removed.taskUid);
    }

    const mirror = found.value;
    const enabled = yield* callsEnabled({ organizationId: mirror.organizationId });

    if (!enabled) {
      return yield* Effect.logInfo("Skipped call mirror indexing because calls are turned off", {
        mirrorId,
        organizationId: mirror.organizationId,
      });
    }

    const document = yield* buildCallMirrorDocument(mirror);
    const added = yield* meilisearch.calls.addDocuments([document]);

    yield* meilisearch.waitForTask(added.taskUid);
  },
);

export const SyncCallMirrorToMeilisearch = implementJob(SyncCallMirrorToMeilisearchDefinition, {
  run: syncCallMirrorToMeilisearch,
});
