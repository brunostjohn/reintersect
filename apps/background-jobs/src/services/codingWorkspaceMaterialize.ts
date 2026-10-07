import { PrismaService } from "@reintersect/database";
import { S3Service, type VercelSandboxInstance } from "@reintersect/effect/services";
import { filePreviewKind } from "@reintersect/effect/types";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { readUploadBytes } from "#assets/readUploadBytes";
import { AGENT_ATTACHMENTS_MOUNT_PATH } from "./codingWorkspaceAttachments";
import { loadAttachmentText } from "./codingWorkspaceAttachmentText";
import { hash, shellQuote } from "./codingWorkspaceHelpers";
import { ATTACHMENTS_FOLDER, assignMaterializedNames } from "./codingWorkspaceMaterializeNames";
import { materializeReferences } from "./codingWorkspaceMaterializeReferences";
import { listMaterializedFiles, type MaterializedFile } from "./codingWorkspaceMaterializeSources";
import {
  isMuxHostedVideo,
  readVideoThumbnail,
  videoManifestFields,
  videoThumbnailPath,
} from "./codingWorkspaceMaterializeVideos";
import {
  CodingWorkspaceMaterializeError,
  ensureEmptyFolder,
  type MaterializedEntry,
  readMaterializedState,
  writeMaterialized,
} from "./codingWorkspaceMaterializeWrite";

export const MAX_MATERIALIZED_COPY_BYTES = 250 * 1024 * 1024;

export interface EnsureMaterializedOptions {
  readonly conversationId: string;
  readonly organizationId: string;
  readonly sandbox: VercelSandboxInstance;
}

interface PlacedEntry {
  readonly file: MaterializedFile;
  readonly entry: MaterializedEntry;
}

export class CodingWorkspaceMaterialize extends Effect.Service<CodingWorkspaceMaterialize>()(
  "@reintersect/background-jobs/CodingWorkspaceMaterialize",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Service;

      type AttachmentFile = MaterializedFile;

      const mountPath = (file: AttachmentFile, options: EnsureMaterializedOptions) => {
        const prefix = `${options.organizationId}/${options.conversationId}/`;

        return file.bucket === s3.agentAttachmentsBucket && file.objectUrl.startsWith(prefix)
          ? Option.some(`${AGENT_ATTACHMENTS_MOUNT_PATH}/${file.objectUrl.slice(prefix.length)}`)
          : Option.none<string>();
      };

      const linkMounted = Effect.fn("codingWorkspaceMaterialize.linkMounted")(function* (
        files: ReadonlyArray<AttachmentFile & { readonly name: string }>,
        options: EnsureMaterializedOptions,
      ) {
        const links = files.flatMap((file) =>
          Option.match(mountPath(file, options), {
            onNone: () => [],
            onSome: (target) => [
              `if [ -e ${shellQuote(target)} ]; then ln -sfn -- ${shellQuote(target)} ${shellQuote(`${ATTACHMENTS_FOLDER}/${file.name}`)} && printf '%s\\n' ${shellQuote(file.id)}; fi`,
            ],
          }),
        );
        const result = yield* options.sandbox.executeCommand({
          command: [`mkdir -p -- ${shellQuote(ATTACHMENTS_FOLDER)}`, ...links].join("\n"),
        });

        if (result.exitCode !== 0) {
          return yield* new CodingWorkspaceMaterializeError({
            message: "The attachments folder could not be prepared.",
          });
        }

        return Array.filter(result.stdout.split("\n"), (line) => line !== "");
      });

      const copyFile = (
        file: AttachmentFile & { readonly name: string },
        sandbox: VercelSandboxInstance,
      ) =>
        readUploadBytes(file).pipe(
          Effect.provideService(S3Service, s3),
          Effect.flatMap((content) =>
            sandbox.writeFiles([{ path: `${ATTACHMENTS_FOLDER}/${file.name}`, content }]),
          ),
          Effect.as(Option.some(file.id)),
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("Could not copy an attachment into the sandbox", {
              cause,
              fileId: file.id,
            }),
          ),
          Effect.orElseSucceed(() => Option.none<string>()),
        );

      const manifestEntry = (file: AttachmentFile, entry: MaterializedEntry) => ({
        id: file.id,
        fileName: file.fileName,
        path: `${ATTACHMENTS_FOLDER}/${entry.name}`,
        mimeType: file.mimeType,
        fileSize: file.fileSize,
        kind: filePreviewKind(file),
        pageCount: file.pageCount,
        renderedPageCount: file.renderedPageCount,
        summaryShort: file.derivative?.summaryShort || null,
        textPath: entry.textPath,
        ...(isMuxHostedVideo(file) ? videoManifestFields(file, entry) : {}),
      });

      const loadThumbnails = (entries: ReadonlyArray<PlacedEntry>) =>
        Effect.forEach(
          Array.filter(
            entries,
            ({ file, entry }) => isMuxHostedVideo(file) && entry.thumbnailPath === null,
          ),
          ({ file, entry }) =>
            readVideoThumbnail(file).pipe(
              Effect.provideService(S3Service, s3),
              Effect.map(
                Option.map((content) => ({
                  id: file.id,
                  path: videoThumbnailPath(entry.name),
                  content,
                })),
              ),
            ),
          { concurrency: 4 },
        ).pipe(Effect.map(Array.getSomes));

      const loadTexts = (entries: ReadonlyArray<PlacedEntry>) =>
        Effect.forEach(
          Array.filter(
            entries,
            ({ file, entry }) => entry.textPath === null && (file.derivative?.partCount ?? 0) > 0,
          ),
          ({ file, entry }) =>
            loadAttachmentText(file).pipe(
              Effect.provideService(PrismaService, db),
              Effect.map(
                Option.map((content) => ({
                  id: file.id,
                  path: `${ATTACHMENTS_FOLDER}/${entry.name}.txt`,
                  content,
                })),
              ),
            ),
          { concurrency: 4 },
        ).pipe(Effect.map(Array.getSomes));

      const materialize = Effect.fn("codingWorkspaceMaterialize.materialize")(function* (
        options: EnsureMaterializedOptions,
      ) {
        const files = yield* listMaterializedFiles(options).pipe(
          Effect.provideService(PrismaService, db),
        );
        const state = yield* readMaterializedState(options.sandbox);
        const references = yield* materializeReferences(options).pipe(
          Effect.provideService(PrismaService, db),
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("Could not mirror web references into the sandbox", { cause }),
          ),
          Effect.orElseSucceed(() => []),
        );

        const untouched = state.entries.length === 0 && state.manifestDigest === "";

        if (files.length === 0 && references.length === 0 && untouched) {
          return yield* ensureEmptyFolder(options.sandbox);
        }

        const fileIds = HashSet.fromIterable(Array.map(files, ({ id }) => id));
        const known = HashMap.fromIterable(Array.map(state.entries, (entry) => [entry.id, entry]));
        const [kept, removed] = Array.partition(
          state.entries,
          ({ id }) => !HashSet.has(fileIds, id),
        );
        const pending = assignMaterializedNames(
          Array.filter(files, (file) => !HashMap.has(known, file.id)),
          Array.map(kept, ({ name }) => name),
        );
        const [stored, videos] = Array.partition(pending, isMuxHostedVideo);
        const linked = yield* linkMounted(stored, options);
        const copied = yield* Effect.forEach(
          Array.filter(
            stored,
            (file) =>
              !Array.contains(linked, file.id) && file.fileSize <= MAX_MATERIALIZED_COPY_BYTES,
          ),
          (file) => copyFile(file, options.sandbox),
          { concurrency: 2 },
        );
        const placed = HashSet.fromIterable([
          ...linked,
          ...Array.getSomes(copied),
          ...Array.map(videos, ({ id }) => id),
        ]);
        const entries = Array.filterMap(files, (file) =>
          Option.orElse(
            Option.map(HashMap.get(known, file.id), (entry) => ({ file, entry })),
            () =>
              Array.findFirst(pending, (candidate) => candidate.id === file.id).pipe(
                Option.filter(() => HashSet.has(placed, file.id)),
                Option.map(({ name }) => ({
                  file,
                  entry: { id: file.id, name, textPath: null, thumbnailPath: null },
                })),
              ),
          ),
        );
        const texts = yield* loadTexts(entries);
        const thumbnails = yield* loadThumbnails(entries);
        const textPaths = HashMap.fromIterable(Array.map(texts, ({ id, path }) => [id, path]));
        const thumbnailPaths = HashMap.fromIterable(
          Array.map(thumbnails, ({ id, path }) => [id, path]),
        );
        const finalEntries = Array.map(entries, ({ file, entry }) => ({
          file,
          entry: {
            ...entry,
            textPath: Option.getOrElse(HashMap.get(textPaths, file.id), () => entry.textPath),
            thumbnailPath: Option.getOrElse(
              HashMap.get(thumbnailPaths, file.id),
              () => entry.thumbnailPath,
            ),
          },
        }));
        const manifest = `${JSON.stringify(
          [
            ...Array.map(finalEntries, ({ file, entry }) => manifestEntry(file, entry)),
            ...references,
          ],
          null,
          2,
        )}\n`;
        const manifestDigest = hash(manifest);

        if (
          HashSet.size(placed) === 0 &&
          texts.length === 0 &&
          thumbnails.length === 0 &&
          removed.length === 0 &&
          manifestDigest === state.manifestDigest
        )
          return;

        const nextState = {
          entries: Array.map(finalEntries, ({ entry }) => entry),
          manifestDigest,
        };

        yield* writeMaterialized({
          sandbox: options.sandbox,
          removed,
          texts,
          thumbnails,
          manifest,
          state: nextState,
        });
        yield* Effect.annotateCurrentSpan({
          "attachments.total": finalEntries.length,
          "attachments.added": HashSet.size(placed),
          "attachments.removed": removed.length,
          "attachments.texts": texts.length,
          "attachments.videos": videos.length,
          "attachments.thumbnails": thumbnails.length,
        });
      });

      const ensure = (options: EnsureMaterializedOptions) =>
        materialize(options).pipe(
          logAndIgnoreFailure({
            label: "Could not materialize the conversation's attachments in the sandbox",
            context: { conversationId: options.conversationId },
          }),
        );

      return { ensure };
    }),
  },
) {}

export const CodingWorkspaceMaterializeLive = CodingWorkspaceMaterialize.Default;
