import { createId } from "@paralleldrive/cuid2";
import { Effect, Schema } from "effect";
import { Directory, File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library/legacy";
import { Share } from "react-native";

export class MediaActionError extends Schema.TaggedError<MediaActionError>()("MediaActionError", {
  action: Schema.Literal("download", "share", "copy", "save"),
}) {}

const SHARE_DIRECTORY = "shared-media";
const UNSAFE_FILE_NAME_CHARACTERS = /[/\\:]/g;
const SHORT_SUBTYPE = /^[a-z0-9]{1,5}$/i;
const SUBTYPE_EXTENSIONS: Record<string, string> = { jpeg: "jpg" };

const safeFileName = (name: string | undefined) =>
  name?.replace(UNSAFE_FILE_NAME_CHARACTERS, "-").trim() || undefined;

const extensionOf = (file: File) => {
  if (file.extension) return file.extension;
  const subtype = file.type.split("/")[1] ?? "";
  return SHORT_SUBTYPE.test(subtype) ? `.${SUBTYPE_EXTENSIONS[subtype] ?? subtype}` : "";
};

const withDisplayName = (directory: Directory, file: File, displayName: string | undefined) =>
  Effect.try({
    try: () => {
      if (displayName === undefined) return file;
      const name = `${displayName}${extensionOf(file)}`;
      file.rename(name);
      return new File(directory, name);
    },
    catch: () => new MediaActionError({ action: "download" }),
  });

const shareDirectory = Effect.acquireRelease(
  Effect.try({
    try: () => {
      const directory = new Directory(Paths.cache, SHARE_DIRECTORY, createId());
      directory.create({ intermediates: true, idempotent: true });
      return directory;
    },
    catch: () => new MediaActionError({ action: "download" }),
  }),
  (directory) => Effect.try(() => directory.delete()).pipe(Effect.ignore),
);

export interface ShareRemoteFileOptions {
  url: string;
  headers?: Record<string, string>;
  fileName?: string;
  displayName?: string;
}

const downloadRemoteFile = ({ url, headers, fileName, displayName }: ShareRemoteFileOptions) =>
  Effect.gen(function* () {
    const directory = yield* shareDirectory;
    const safeName = safeFileName(fileName);
    const destination = safeName ? new File(directory, safeName) : directory;
    const downloaded = yield* Effect.tryPromise({
      try: (signal) =>
        File.downloadFileAsync(url, destination, { headers, idempotent: true, signal }),
      catch: () => new MediaActionError({ action: "download" }),
    });

    return yield* withDisplayName(directory, downloaded, safeFileName(displayName));
  });

export const shareRemoteFile = (options: ShareRemoteFileOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const file = yield* downloadRemoteFile(options);

      yield* Effect.uninterruptible(
        Effect.tryPromise({
          try: () => Share.share({ url: file.uri }),
          catch: () => new MediaActionError({ action: "share" }),
        }),
      );
    }),
  ).pipe(Effect.withSpan("media.shareRemoteFile"));

const requestSavePermission = Effect.tryPromise({
  try: () => MediaLibrary.requestPermissionsAsync(true),
  catch: () => new MediaActionError({ action: "save" }),
}).pipe(
  Effect.filterOrFail(
    ({ granted }) => granted,
    () => new MediaActionError({ action: "save" }),
  ),
);

export const saveRemoteImage = (options: ShareRemoteFileOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* requestSavePermission;
      const file = yield* downloadRemoteFile(options);

      yield* Effect.tryPromise({
        try: () => MediaLibrary.saveToLibraryAsync(file.uri),
        catch: () => new MediaActionError({ action: "save" }),
      });
    }),
  ).pipe(Effect.withSpan("media.saveRemoteImage"));

export const shareMessage = (message: string) =>
  Effect.tryPromise({
    try: () => Share.share({ message }),
    catch: () => new MediaActionError({ action: "share" }),
  });
