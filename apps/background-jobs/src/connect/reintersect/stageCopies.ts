import type { JSONContent } from "@tiptap/core";
import type { CopyLocation } from "#connect/copies/types";
import type { ApplyBase } from "#connect/reintersect/types";
import { Effect, Option } from "effect";
import { stageCopies } from "#connect/copies/stage";
import { NO_COPIES } from "#connect/copies/types";
import { findObject, findReplica } from "#connect/replicas";

interface RegisteredObject {
  readonly id: string;
  readonly retractedAt: Date | null;
}

export interface StageMirrorCopiesOptions {
  readonly context: ApplyBase;
  readonly registered: Option.Option<RegisteredObject>;
  readonly source: CopyLocation;
  readonly documents: ReadonlyArray<JSONContent>;
}

export const stageMirrorCopies = Effect.fn("connect.stageMirrorCopies")(function* ({
  context,
  registered,
  source,
  documents,
}: StageMirrorCopiesOptions) {
  const { delivery, sourcePeer, targetPeer, connection } = context;
  const updating = delivery.op === "update";

  if (Option.exists(registered, ({ retractedAt }) => retractedAt !== null)) return NO_COPIES;

  const objectId = yield* Effect.if(updating, {
    onTrue: () =>
      findObject({ originPeerId: sourcePeer.id, originRowId: source.locationId }).pipe(
        Effect.map(Option.map(({ id }) => id)),
      ),
    onFalse: () => Effect.succeed(Option.map(registered, ({ id }) => id)),
  });
  const replica = yield* Effect.transposeMapOption(objectId, (id) =>
    findReplica({ objectId: id, peerId: targetPeer.id }),
  ).pipe(Effect.map(Option.flatten));
  const mirrorable = updating
    ? Option.exists(replica, ({ state }) => state === "live")
    : Option.isNone(replica);

  if (!mirrorable) return NO_COPIES;

  return yield* stageCopies({
    targetPeer,
    sourceOrgId: sourcePeer.organizationId,
    createdByMemberId: connection.createdByMemberId,
    source,
    documents,
  });
});
