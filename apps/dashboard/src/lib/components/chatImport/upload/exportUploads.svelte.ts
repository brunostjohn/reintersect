import type { SlackExportUploadFailureReason } from "$lib/analytics/types";
import type { ChatImportExportPartRow, ChatImportProvider } from "$lib/components/chatImport/types";
import { Array, Clock, Effect, Either, Option, Schema } from "effect";
import { on } from "svelte/events";
import { SvelteMap } from "svelte/reactivity";
import { analytics } from "$lib/analytics";
import { ReintersectClientRuntime } from "$lib/effect";
import { SlackExportClient } from "./slackExportClient";
import {
  dedupeExportFiles,
  exportPartKey,
  fileIdentity,
  sameExportPart,
  validateExportFile,
} from "./validateExportFile";

export type UploadPartState = "queued" | "uploading" | "done" | "failed";

export interface UploadPart {
  readonly key: string;
  readonly importId: string;
  readonly provider: ChatImportProvider;
  readonly file: File;
  readonly progress: number;
  readonly state: UploadPartState;
  readonly reason?: SlackExportUploadFailureReason;
  readonly partId?: string;
  readonly uploadUrl?: string;
  readonly uploadExpiresAt?: number;
}

export interface AddExportFilesOptions {
  readonly importId: string;
  readonly provider: ChatImportProvider;
  readonly files: ReadonlyArray<File>;
  readonly serverParts: ReadonlyArray<ChatImportExportPartRow>;
}

const UPLOAD_URL_MARGIN_MS = 60_000;

const RETRYABLE_REASONS: ReadonlyArray<SlackExportUploadFailureReason> = [
  "reserve",
  "upload",
  "complete",
];

class ExportUploadStepError extends Schema.TaggedError<ExportUploadStepError>()(
  "ExportUploadStepError",
  { step: Schema.Literal("reserve", "upload", "complete") },
) {}

const failAt = (step: ExportUploadStepError["step"]) =>
  Effect.mapError(() => new ExportUploadStepError({ step }));

const isActive = (part: UploadPart) => part.state === "queued" || part.state === "uploading";

export const isRetryable = (part: UploadPart) =>
  part.state === "failed" &&
  part.reason !== undefined &&
  Array.contains(RETRYABLE_REASONS, part.reason);

const preventUnload = (event: BeforeUnloadEvent) => event.preventDefault();

const unloadGuard = Effect.acquireRelease(
  Effect.sync(() => on(window, "beforeunload", preventUnload)),
  (off) => Effect.sync(off),
);

class ExportUploads {
  readonly #parts = new SvelteMap<string, UploadPart>();
  readonly #queue = Effect.unsafeMakeSemaphore(1);

  readonly #all = $derived(Array.fromIterable(this.#parts.values()));
  readonly #busy = $derived(Array.some(this.#all, isActive));
  readonly #failed = $derived(Array.filter(this.#all, (part) => part.state === "failed"));
  readonly #allDone = $derived(
    this.#all.length > 0 && Array.every(this.#all, (part) => part.state === "done"),
  );

  get busy() {
    return this.#busy;
  }

  get failed() {
    return this.#failed;
  }

  get allDone() {
    return this.#allDone;
  }

  partsFor = (importId: string) => Array.filter(this.#all, (part) => part.importId === importId);

  busyFor = (importId: string) => Array.some(this.partsFor(importId), isActive);

  add = ({ importId, provider, files, serverParts }: AddExportFilesOptions) => {
    for (const file of dedupeExportFiles(files)) {
      const key = exportPartKey(importId, file);
      const existing = Option.fromNullable(this.#parts.get(key));

      if (Option.exists(existing, (part) => part.state !== "failed")) continue;

      const stoppedPartId = Array.findFirst(
        serverParts,
        (part) => part.status === "reserved" && sameExportPart(part, fileIdentity(file)),
      ).pipe(Option.map((part) => part.id));
      const partId = Option.orElse(
        Option.flatMapNullable(existing, (part) => part.partId),
        () => stoppedPartId,
      ).pipe(Option.getOrUndefined);

      Either.match(validateExportFile(file, provider), {
        onLeft: (reason) => {
          this.#parts.set(key, {
            key,
            importId,
            provider,
            file,
            progress: 0,
            state: "failed",
            reason,
          });
          this.#captureFailure({ importId, provider }, reason);
        },
        onRight: () => {
          const previous = Option.getOrUndefined(existing);
          const part: UploadPart = {
            key,
            importId,
            provider,
            file,
            progress: 0,
            state: "queued",
            partId,
            uploadUrl: previous?.uploadUrl,
            uploadExpiresAt: previous?.uploadExpiresAt,
          };

          this.#parts.set(key, part);
          this.#enqueue(part);
        },
      });
    }
  };

  retry = (key: string) => {
    const part = this.#parts.get(key);
    if (!(part && isRetryable(part))) return;

    this.#update(key, { state: "queued", progress: 0, reason: undefined });
    this.#enqueue(part);
  };

  remove = (key: string) => {
    if (this.#parts.get(key)?.state !== "failed") return;

    this.#parts.delete(key);
  };

  #update = (key: string, patch: Partial<UploadPart>) => {
    const part = this.#parts.get(key);
    if (part) this.#parts.set(key, { ...part, ...patch });
  };

  #captureFailure = (
    { importId, provider }: Pick<UploadPart, "importId" | "provider">,
    reason: SlackExportUploadFailureReason,
  ) =>
    analytics.capture("import_export_upload_failed", {
      provider,
      reason,
      part_count: this.partsFor(importId).length,
    });

  #enqueue = (queued: UploadPart) =>
    ReintersectClientRuntime.runFork(
      unloadGuard.pipe(
        Effect.zipRight(this.#queue.withPermits(1)(this.#upload(queued))),
        Effect.scoped,
        Effect.provide(SlackExportClient.Default),
      ),
    );

  #upload = ({ key, importId, provider, file }: UploadPart) =>
    Effect.gen(this, function* () {
      const client = yield* SlackExportClient;

      const part = this.#parts.get(key);
      if (part?.state !== "queued") return;

      this.#update(key, { state: "uploading", progress: 0 });

      const stored = yield* Option.match(Option.fromNullable(part.partId), {
        onNone: () => Effect.succeed(false),
        onSome: (partId) =>
          client.complete(partId).pipe(
            Effect.as(true),
            Effect.catchTag("SlackExportUploadMissingError", () => Effect.succeed(false)),
            failAt("complete"),
          ),
      });

      if (!stored) {
        const now = yield* Clock.currentTimeMillis;

        const target = yield* Option.all({
          partId: Option.fromNullable(part.partId),
          uploadUrl: Option.fromNullable(part.uploadUrl),
          expiresAt: Option.fromNullable(part.uploadExpiresAt),
        }).pipe(
          Option.filter(({ expiresAt }) => expiresAt - UPLOAD_URL_MARGIN_MS > now),
          Option.match({
            onSome: Effect.succeed,
            onNone: () =>
              Option.match(Option.fromNullable(part.partId), {
                onNone: () => client.reserve({ importId, file }),
                onSome: (partId) =>
                  client.reserve({ importId, file, partId }).pipe(
                    Effect.catchTags({
                      ChatImportNotFoundError: () => client.reserve({ importId, file }),
                      ChatImportStateError: () => client.reserve({ importId, file }),
                    }),
                  ),
              }).pipe(
                failAt("reserve"),
                Effect.map(({ partId, uploadUrl, expiresAt }) => ({
                  partId,
                  uploadUrl,
                  expiresAt: expiresAt.getTime(),
                })),
                Effect.tap(({ partId, uploadUrl, expiresAt }) =>
                  Effect.sync(() =>
                    this.#update(key, { partId, uploadUrl, uploadExpiresAt: expiresAt }),
                  ),
                ),
              ),
          }),
        );

        yield* client
          .put({
            uploadUrl: target.uploadUrl,
            file,
            onProgress: (progress) => this.#update(key, { progress }),
          })
          .pipe(failAt("upload"));
        yield* client.complete(target.partId).pipe(failAt("complete"));
      }

      this.#update(key, { state: "done", progress: 100, uploadUrl: undefined });
    }).pipe(
      Effect.catchTag("ExportUploadStepError", ({ step }) =>
        Effect.sync(() => {
          this.#update(key, { state: "failed", reason: step });
          this.#captureFailure({ importId, provider }, step);
        }),
      ),
    );
}

export const exportUploads = new ExportUploads();
