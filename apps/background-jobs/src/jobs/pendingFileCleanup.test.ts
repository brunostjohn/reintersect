import type {
  ClaimPendingFileOptions,
  FileCleanupRecord,
  PendingFileCleanupDatabase,
} from "./types";
import { describe, expect, it } from "@effect/vitest";
import { GenericError, S3DeleteCause, S3Error } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { S3Test, S3TestLayer } from "@reintersect/effect/test";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe, Ref } from "effect";
import {
  isPendingFileCleanupCandidate,
  runPendingFileCleanupBatch,
} from "./pendingFileCleanup/run";

const CUTOFF = new Date("2026-07-11T00:00:00.000Z");
const STALE = new Date("2026-07-10T00:00:00.000Z");
const FRESH = new Date("2026-07-12T00:00:00.000Z");

const AGENT_ATTACHMENTS_BUCKET = "reintersect-agent-uploads-dev";
const ORG_ID = "org-1";
const RASTER_VARIANT_KEYS = [
  `${ORG_ID}/variants/raster/w320.webp`,
  `${ORG_ID}/variants/raster/w768.avif`,
];

interface MakeFileOptions {
  readonly id: string;
  readonly agentAttachmentSource?: FileCleanupRecord["agentAttachmentSource"];
  readonly agentConversationAttachment?: FileCleanupRecord["agentConversationAttachment"];
  readonly bucket?: string;
  readonly locationId?: string | null;
  readonly mimeType?: string;
  readonly status?: FileCleanupRecord["status"];
  readonly updatedAt?: Date;
  readonly uploadLocation?: FileCleanupRecord["uploadLocation"];
}

const makeFile = ({
  id,
  agentAttachmentSource = null,
  agentConversationAttachment = null,
  bucket = "apollo",
  locationId = null,
  mimeType = "text/plain",
  status = "Pending",
  updatedAt = STALE,
  uploadLocation = null,
}: MakeFileOptions): FileCleanupRecord => ({
  bucket,
  agentAttachmentSource,
  agentConversationAttachment,
  id,
  locationId,
  member: { organizationId: ORG_ID },
  mimeType,
  objectUrl: `files/${id}`,
  status,
  updatedAt,
  uploadLocation,
});

interface MakeHarnessOptions {
  readonly claimFailures?: ReadonlyArray<string>;
  readonly claimMisses?: ReadonlyArray<string>;
  readonly completeFailures?: ReadonlyArray<string>;
  readonly deleteFailures?: ReadonlyArray<string>;
  readonly files: ReadonlyArray<FileCleanupRecord>;
  readonly loadFailure?: boolean;
}

const makeHarness = Effect.fn("PendingFileCleanupJob.test.makeHarness")(function* ({
  claimFailures = [],
  claimMisses = [],
  completeFailures = [],
  deleteFailures = [],
  files,
  loadFailure = false,
}: MakeHarnessOptions) {
  const state = yield* Ref.make(files);
  const deleted = yield* Ref.make<ReadonlyArray<{ bucket: string; key: string }>>(Array.empty());

  const claimFailureIds = HashSet.fromIterable(claimFailures);
  const claimMissIds = HashSet.fromIterable(claimMisses);
  const completeFailureIds = HashSet.fromIterable(completeFailures);
  const deleteFailureIds = HashSet.fromIterable(deleteFailures);

  const loadFiles = Effect.fn("PendingFileCleanupJob.test.loadFiles")(function* (cutoff: Date) {
    return yield* Effect.if(loadFailure, {
      onFalse: () =>
        Ref.get(state).pipe(
          Effect.map(Array.filter((file) => file.updatedAt.getTime() <= cutoff.getTime())),
        ),
      onTrue: () => Effect.fail(new GenericError({ message: "load failed" })),
    });
  });
  const claimFile = Effect.fn("PendingFileCleanupJob.test.claimFile")(function* ({
    cutoff,
    file,
  }: ClaimPendingFileOptions) {
    return yield* Effect.if(HashSet.has(claimFailureIds, file.id), {
      onTrue: () => Effect.fail(new GenericError({ message: "claim failed" })),
      onFalse: () =>
        Effect.if(HashSet.has(claimMissIds, file.id), {
          onTrue: () => Effect.succeed(false),
          onFalse: () =>
            Ref.modify(state, (current) => {
              const claimed = pipe(
                current,
                Array.some(
                  (candidate) =>
                    candidate.id === file.id &&
                    candidate.status === file.status &&
                    candidate.updatedAt.getTime() === file.updatedAt.getTime() &&
                    isPendingFileCleanupCandidate(candidate, cutoff),
                ),
              );
              const next = pipe(
                current,
                Array.map((candidate) =>
                  claimed && candidate.id === file.id
                    ? { ...candidate, status: "MarkedForDeletion" as const }
                    : candidate,
                ),
              );

              return [claimed, next];
            }),
        }),
    });
  });
  const completeFile = Effect.fn("PendingFileCleanupJob.test.completeFile")(function* (
    fileId: string,
  ) {
    yield* Effect.if(HashSet.has(completeFailureIds, fileId), {
      onTrue: () => Effect.fail(new GenericError({ message: "complete failed" })),
      onFalse: () =>
        Ref.update(
          state,
          Array.map((file) =>
            file.id === fileId && file.status === "MarkedForDeletion"
              ? { ...file, status: "Pruned" as const }
              : file,
          ),
        ),
    });
  });
  const recordDelete = Effect.fn("PendingFileCleanupJob.test.recordDelete")(function* (
    key: string,
    bucket: string,
  ) {
    const fileId = key.replace("files/", "");

    yield* Effect.if(HashSet.has(deleteFailureIds, fileId), {
      onTrue: () =>
        Effect.fail(
          new S3Error({
            cause: new S3DeleteCause({ originalError: Option.none() }),
          }),
        ),
      onFalse: () => Ref.update(deleted, Array.append({ bucket, key })),
    });
  });
  const deleteFile = (key: string, bucket: "apollo" | "aphrodite" = "aphrodite") =>
    recordDelete(key, bucket);
  const deleteAgentAttachment = (key: string) => recordDelete(key, AGENT_ATTACHMENTS_BUCKET);
  const database = {
    claimFile,
    completeFile,
    loadFiles,
  } satisfies PendingFileCleanupDatabase;

  return {
    agentAttachmentsBucket: AGENT_ATTACHMENTS_BUCKET,
    database,
    deleteAgentAttachment,
    deleteFile,
    deleted: Ref.get(deleted),
    files: Ref.get(state),
  };
});

const statusById = (files: ReadonlyArray<FileCleanupRecord>) =>
  pipe(
    files,
    Array.map((file) => [file.id, file.status] as const),
    HashMap.fromIterable,
  );

describe("pending file cleanup", () => {
  it.effect(
    "prunes stale Pending and unassociated Uploaded files",
    Effect.fn("PendingFileCleanupJob.test.prunesEligibleFiles")(function* () {
      const harness = yield* makeHarness({
        files: [
          makeFile({ id: "pending" }),
          makeFile({ id: "uploaded", status: "Uploaded" }),
          makeFile({ id: "fresh", updatedAt: FRESH }),
        ],
      });

      yield* runPendingFileCleanupBatch({
        agentAttachmentsBucket: harness.agentAttachmentsBucket,
        cutoff: CUTOFF,
        database: harness.database,
        deleteAgentAttachment: harness.deleteAgentAttachment,
        deleteFile: harness.deleteFile,
      });

      const statuses = statusById(yield* harness.files);
      const deleted = pipe(
        yield* harness.deleted,
        Array.map(({ key }) => key),
        Array.sort(Order.string),
      );

      expect(HashMap.get(statuses, "pending")).toEqual(Option.some("Pruned"));
      expect(HashMap.get(statuses, "uploaded")).toEqual(Option.some("Pruned"));
      expect(HashMap.get(statuses, "fresh")).toEqual(Option.some("Pending"));
      expect(deleted).toEqual(["files/pending", "files/uploaded"]);
    }, Effect.provide(S3TestLayer)),
  );

  it.effect(
    "conceals associated Uploaded files from deletion",
    Effect.fn("PendingFileCleanupJob.test.concealsAssociatedFiles")(function* () {
      const harness = yield* makeHarness({
        files: [
          makeFile({
            id: "associated",
            locationId: "reply-1",
            status: "Uploaded",
            uploadLocation: "Comment",
          }),
        ],
      });

      yield* runPendingFileCleanupBatch({
        agentAttachmentsBucket: harness.agentAttachmentsBucket,
        cutoff: CUTOFF,
        database: harness.database,
        deleteAgentAttachment: harness.deleteAgentAttachment,
        deleteFile: harness.deleteFile,
      });

      expect(HashMap.get(statusById(yield* harness.files), "associated")).toEqual(
        Option.some("Uploaded"),
      );
      expect(yield* harness.deleted).toEqual([]);
    }, Effect.provide(S3TestLayer)),
  );

  it.effect(
    "does not delete a file after losing the claim race",
    Effect.fn("PendingFileCleanupJob.test.claimRace")(function* () {
      const harness = yield* makeHarness({
        claimMisses: ["raced"],
        files: [makeFile({ id: "raced" })],
      });

      yield* runPendingFileCleanupBatch({
        agentAttachmentsBucket: harness.agentAttachmentsBucket,
        cutoff: CUTOFF,
        database: harness.database,
        deleteAgentAttachment: harness.deleteAgentAttachment,
        deleteFile: harness.deleteFile,
      });

      expect(HashMap.get(statusById(yield* harness.files), "raced")).toEqual(
        Option.some("Pending"),
      );
      expect(yield* harness.deleted).toEqual([]);
    }, Effect.provide(S3TestLayer)),
  );

  it.effect(
    "contains per-file database and object-storage failures",
    Effect.fn("PendingFileCleanupJob.test.containsFailures")(function* () {
      const harness = yield* makeHarness({
        claimFailures: ["claim-failure"],
        completeFailures: ["complete-failure"],
        deleteFailures: ["delete-failure"],
        files: [
          makeFile({ id: "claim-failure" }),
          makeFile({ id: "delete-failure" }),
          makeFile({ id: "complete-failure" }),
          makeFile({ id: "success" }),
        ],
      });

      yield* runPendingFileCleanupBatch({
        agentAttachmentsBucket: harness.agentAttachmentsBucket,
        cutoff: CUTOFF,
        database: harness.database,
        deleteAgentAttachment: harness.deleteAgentAttachment,
        deleteFile: harness.deleteFile,
      });

      const statuses = statusById(yield* harness.files);
      const deleted = pipe(
        yield* harness.deleted,
        Array.map(({ key }) => key),
        Array.sort(Order.string),
      );

      expect(HashMap.get(statuses, "claim-failure")).toEqual(Option.some("Pending"));
      expect(HashMap.get(statuses, "delete-failure")).toEqual(Option.some("MarkedForDeletion"));
      expect(HashMap.get(statuses, "complete-failure")).toEqual(Option.some("MarkedForDeletion"));
      expect(HashMap.get(statuses, "success")).toEqual(Option.some("Pruned"));
      expect(deleted).toEqual(["files/complete-failure", "files/success"]);
    }, Effect.provide(S3TestLayer)),
  );

  it.effect(
    "deletes the variant ladder of a pruned raster file",
    Effect.fn("PendingFileCleanupJob.test.deletesRasterVariants")(function* () {
      const s3 = yield* S3Service;
      const s3Test = yield* S3Test;

      const harness = yield* makeHarness({
        files: [makeFile({ id: "raster", mimeType: "image/png" })],
      });

      yield* Effect.forEach(
        RASTER_VARIANT_KEYS,
        (key) => s3.uploadFile({ bucket: "aphrodite", file: "", key }),
        { discard: true },
      );
      yield* runPendingFileCleanupBatch({
        agentAttachmentsBucket: harness.agentAttachmentsBucket,
        cutoff: CUTOFF,
        database: harness.database,
        deleteAgentAttachment: harness.deleteAgentAttachment,
        deleteFile: harness.deleteFile,
      });

      expect(HashMap.get(statusById(yield* harness.files), "raster")).toEqual(
        Option.some("Pruned"),
      );
      expect(yield* s3Test.getDeletedFiles).toEqual(
        Array.map(RASTER_VARIANT_KEYS, (key) => ({ bucket: "aphrodite", key })),
      );
    }, Effect.provide(S3TestLayer)),
  );

  it.effect(
    "never touches the variant prefix of a non-raster file",
    Effect.fn("PendingFileCleanupJob.test.skipsNonRasterVariants")(function* () {
      const s3 = yield* S3Service;
      const s3Test = yield* S3Test;

      const harness = yield* makeHarness({
        files: [makeFile({ id: "document", mimeType: "application/pdf" })],
      });

      yield* s3.uploadFile({
        bucket: "aphrodite",
        file: "",
        key: `${ORG_ID}/variants/document/w320.webp`,
      });
      yield* runPendingFileCleanupBatch({
        agentAttachmentsBucket: harness.agentAttachmentsBucket,
        cutoff: CUTOFF,
        database: harness.database,
        deleteAgentAttachment: harness.deleteAgentAttachment,
        deleteFile: harness.deleteFile,
      });

      expect(HashMap.get(statusById(yield* harness.files), "document")).toEqual(
        Option.some("Pruned"),
      );
      expect(yield* s3Test.getDeletedFiles).toEqual([]);
    }, Effect.provide(S3TestLayer)),
  );

  it.effect(
    "surfaces a batch-load database failure for worker retry",
    Effect.fn("PendingFileCleanupJob.test.surfacesLoadFailure")(function* () {
      const harness = yield* makeHarness({ files: [], loadFailure: true });
      const error = yield* runPendingFileCleanupBatch({
        agentAttachmentsBucket: harness.agentAttachmentsBucket,
        cutoff: CUTOFF,
        database: harness.database,
        deleteAgentAttachment: harness.deleteAgentAttachment,
        deleteFile: harness.deleteFile,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "GenericError", message: "load failed" });
    }, Effect.provide(S3TestLayer)),
  );
});

describe("agent attachment cleanup", () => {
  const agentFile = (id: string, overrides?: Partial<Parameters<typeof makeFile>[0]>) =>
    makeFile({
      id,
      agentAttachmentSource: "Picker",
      bucket: AGENT_ATTACHMENTS_BUCKET,
      locationId: "user-message-1",
      status: "Uploaded",
      ...overrides,
    });

  it.effect(
    "sweeps a finalized attachment that never reached a message",
    Effect.fn("PendingFileCleanupJob.test.sweepsUnattachedAgentFile")(function* () {
      const harness = yield* makeHarness({ files: [agentFile("orphan")] });

      yield* runPendingFileCleanupBatch({
        agentAttachmentsBucket: harness.agentAttachmentsBucket,
        cutoff: CUTOFF,
        database: harness.database,
        deleteAgentAttachment: harness.deleteAgentAttachment,
        deleteFile: harness.deleteFile,
      });

      expect(HashMap.get(statusById(yield* harness.files), "orphan")).toEqual(
        Option.some("Pruned"),
      );
      expect(yield* harness.deleted).toEqual([
        { bucket: AGENT_ATTACHMENTS_BUCKET, key: "files/orphan" },
      ]);
    }, Effect.provide(S3TestLayer)),
  );

  it.effect(
    "keeps an attachment that a message already carries",
    Effect.fn("PendingFileCleanupJob.test.keepsAttachedAgentFile")(function* () {
      const harness = yield* makeHarness({
        files: [agentFile("attached", { agentConversationAttachment: { id: "attachment-1" } })],
      });

      yield* runPendingFileCleanupBatch({
        agentAttachmentsBucket: harness.agentAttachmentsBucket,
        cutoff: CUTOFF,
        database: harness.database,
        deleteAgentAttachment: harness.deleteAgentAttachment,
        deleteFile: harness.deleteFile,
      });

      expect(HashMap.get(statusById(yield* harness.files), "attached")).toEqual(
        Option.some("Uploaded"),
      );
      expect(yield* harness.deleted).toEqual([]);
    }, Effect.provide(S3TestLayer)),
  );

  it.effect(
    "still routes a CDN file to the bucket-scoped deleter",
    Effect.fn("PendingFileCleanupJob.test.routesCdnFile")(function* () {
      const harness = yield* makeHarness({ files: [makeFile({ id: "cdn" })] });

      yield* runPendingFileCleanupBatch({
        agentAttachmentsBucket: harness.agentAttachmentsBucket,
        cutoff: CUTOFF,
        database: harness.database,
        deleteAgentAttachment: harness.deleteAgentAttachment,
        deleteFile: harness.deleteFile,
      });

      expect(yield* harness.deleted).toEqual([{ bucket: "apollo", key: "files/cdn" }]);
    }, Effect.provide(S3TestLayer)),
  );
});
