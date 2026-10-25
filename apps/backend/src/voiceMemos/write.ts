import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import type { RecordedVoiceMemo, VoiceMemoHost } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { getVoiceMemoNodes } from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Array, Clock, Effect, HashSet, Option } from "effect";

const AUDIO_MIME_PREFIX = "audio/";

const memoIds = (content: JSONContent | null | undefined) =>
  HashSet.fromIterable(Array.map(getVoiceMemoNodes(content), ({ id }) => id));

const hostColumns = (host: VoiceMemoHost) =>
  host.kind === "comment"
    ? { teamId: host.teamId, commentId: host.id, memberChatMessageId: null }
    : { teamId: null, commentId: null, memberChatMessageId: host.id };

interface SendableUpload {
  readonly id: string;
  readonly memberId: string;
  readonly mimeType: string;
  readonly status: string;
  readonly uploadLocation: string | null;
  readonly locationId: string | null;
}

const sendable = (memberId: string, upload: SendableUpload) =>
  upload.memberId === memberId &&
  upload.status === "Uploaded" &&
  upload.uploadLocation === null &&
  upload.locationId === null &&
  upload.mimeType.startsWith(AUDIO_MIME_PREFIX);

export interface RecordVoiceMemosOptions {
  readonly ctx: SessionCtx;
  readonly host: VoiceMemoHost;
  readonly content: JSONContent;
}

export const recordVoiceMemos = Effect.fn("voiceMemos.record")(function* ({
  ctx,
  host,
  content,
}: RecordVoiceMemosOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const nodes = Array.dedupeWith(getVoiceMemoNodes(content), (left, right) => left.id === right.id);

  if (!Array.isNonEmptyReadonlyArray(nodes)) return Array.empty<RecordedVoiceMemo>();

  const ids = Array.map(nodes, ({ id }) => id);
  const [uploads, existing] = yield* Effect.all([
    tx.run(builder.fileUpload.where("id", "IN", ids)),
    tx.run(builder.voiceMemo.where("fileUploadId", "IN", ids)),
  ]);
  const recorded = HashSet.fromIterable(Array.map(existing, ({ fileUploadId }) => fileUploadId));
  const rejected = Array.filter(
    nodes,
    ({ id }) =>
      HashSet.has(recorded, id) ||
      !Option.exists(
        Array.findFirst(uploads, (upload) => upload.id === id),
        (upload) => sendable(ctx.memberId, upload),
      ),
  );

  yield* Effect.annotateCurrentSpan({
    "voice_memo.count": nodes.length,
    "voice_memo.rejected": rejected.length,
  });

  if (Array.isNonEmptyReadonlyArray(rejected)) {
    return yield* new InvalidArgumentException({
      argumentName: "content",
      message: "A voice memo can only be sent once, by the person who recorded it",
    });
  }

  const memos = Array.map(
    nodes,
    ({ id, durationMs }): RecordedVoiceMemo => ({
      id: createId(),
      fileUploadId: id,
      durationMs: Math.max(0, Math.round(durationMs)),
    }),
  );

  yield* Effect.forEach(
    memos,
    ({ id, fileUploadId, durationMs }) =>
      tx.mutate.voiceMemo.insert({
        id,
        organizationId: ctx.orgId,
        fileUploadId,
        ...hostColumns(host),
        senderMemberId: ctx.memberId,
        durationMs,
        status: "pending",
        failure: null,
        attempt: 0,
        transcriptRevision: 0,
        speakerRevision: 0,
        language: null,
        summary: null,
        summaryModel: null,
        summaryPromptVersion: null,
        transcribedAt: null,
        createdAt: now,
        updatedAt: now,
      }),
    { discard: true },
  );

  return memos;
});

export interface ReconcileEditedVoiceMemosOptions {
  readonly host: VoiceMemoHost;
  readonly previous: JSONContent | null | undefined;
  readonly next: JSONContent;
}

export const reconcileEditedVoiceMemos = Effect.fn("voiceMemos.reconcileEdit")(function* ({
  host,
  previous,
  next,
}: ReconcileEditedVoiceMemosOptions) {
  const tx = yield* TransactionService;

  const before = memoIds(previous);
  const after = memoIds(next);
  const added = HashSet.difference(after, before);
  const removed = HashSet.toValues(HashSet.difference(before, after));

  if (HashSet.size(added) > 0) {
    return yield* new InvalidArgumentException({
      argumentName: "content",
      message: "Voice memos can only be sent, not added by editing a message",
    });
  }

  if (!Array.isNonEmptyReadonlyArray(removed)) return;

  const memos = builder.voiceMemo.where("fileUploadId", "IN", removed);
  const dropped = yield* tx.run(
    host.kind === "comment"
      ? memos.where("commentId", "=", host.id)
      : memos.where("memberChatMessageId", "=", host.id),
  );

  yield* Effect.forEach(dropped, ({ id }) => tx.mutate.voiceMemo.delete({ id }), {
    discard: true,
  });
});
