import type { ExternalReferenceDetails, ExternalReferenceTarget } from "@reintersect/effect/schema";
import type { WrittenConnectorResource } from "@reintersect/effect/services";
import { connectorResourceStateOf } from "@reintersect/effect/schema";
import { ConnectorResources, recordIntegrationMemberAccess } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Match } from "effect";
import {
  scheduleConnectorMemoryConsolidation,
  scheduleReferenceContextRefresh,
} from "#agentMemorySync";

export interface ReferenceFollowUpsOptions {
  readonly organizationId: string;
  readonly written: WrittenConnectorResource;
}

export const scheduleReferenceFollowUps = Effect.fn("appReferences.scheduleFollowUps")(function* ({
  organizationId,
  written,
}: ReferenceFollowUpsOptions) {
  const settled =
    written.previous !== null &&
    !connectorResourceStateOf(written.previous).terminal &&
    connectorResourceStateOf(written.next).terminal;
  const revised =
    written.revision.previous !== null && written.revision.previous !== written.revision.next;

  const quietly = (label: string) =>
    logAndIgnoreFailure({ label, context: { externalRef: written.externalRef } });

  yield* scheduleConnectorMemoryConsolidation(organizationId).pipe(
    quietly("Scheduling connector memory consolidation failed"),
    Effect.when(() => settled),
  );
  yield* scheduleReferenceContextRefresh({ externalRef: written.externalRef, organizationId }).pipe(
    quietly("Scheduling a reference context refresh failed"),
    Effect.when(() => revised),
  );
});

export interface PersistReferenceSnapshotOptions {
  readonly organizationId: string;
  readonly details: ExternalReferenceDetails;
  readonly target: ExternalReferenceTarget;
  readonly now: Date;
}

export const persistReferenceSnapshot = Effect.fn("appReferences.persistSnapshot")(function* ({
  organizationId,
  details,
  target,
  now,
}: PersistReferenceSnapshotOptions) {
  const resources = yield* ConnectorResources;

  const written = yield* resources.writeConnectorResourceSnapshot({
    details,
    now,
    organizationId,
    target,
  });

  yield* scheduleReferenceFollowUps({ organizationId, written });

  return written;
});

export interface RecordReferenceAccessOptions {
  readonly organizationId: string;
  readonly memberId: string;
  readonly details: ExternalReferenceDetails;
  readonly externalRef: string;
  readonly now: Date;
}

export const recordReferenceAccess = ({
  organizationId,
  memberId,
  details,
  externalRef,
  now,
}: RecordReferenceAccessOptions) =>
  Match.value(details).pipe(
    Match.when({ provider: "integration" }, ({ access }) =>
      recordIntegrationMemberAccess({ organizationId, externalRef, memberId, access, now }).pipe(
        logAndIgnoreFailure({
          label: "Could not record a member's access to an app reference",
          context: { externalRef },
        }),
      ),
    ),
    Match.orElse(() => Effect.void),
  );
