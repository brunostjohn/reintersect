import type { JSONContent } from "@tiptap/core";
import type {
  ChatUpload,
  ChatUploadClient,
} from "$lib/components/circleChat/composer/chatUpload.svelte";
import type { StagedHeld } from "./stagedHeld.svelte";
import { Array, Effect, Option, pipe } from "effect";
import { StagedLiveUploadFailed, StagedLiveUploads } from "./stagedPipeline";

export interface PageLiveUploadsOptions {
  readonly held: StagedHeld;
  readonly client: ChatUploadClient;
}

const isAdoptable = ({ kind, status }: ChatUpload) =>
  kind === "video" || status === "uploading" || status === "uploaded";

const settledNode = (upload: ChatUpload) =>
  Effect.async<JSONContent, StagedLiveUploadFailed>((resume) => {
    const check = () => {
      const { status, node } = upload;

      if (status === "failed") resume(Effect.fail(new StagedLiveUploadFailed()));
      if (status === "uploaded" && node !== undefined) resume(Effect.succeed(node));
    };

    upload.own(check);
    check();

    return Effect.sync(() => {
      upload.own(() => undefined);
      upload.abort();
    });
  });

export const pageLiveUploads = ({ held, client }: PageLiveUploadsOptions) =>
  StagedLiveUploads.of({
    adopt: (messageId, file) =>
      pipe(
        Array.findFirst(held.uploads(messageId), ({ localId }) => localId === file.localId),
        Option.filter(isAdoptable),
        Option.map((upload) =>
          Effect.suspend(() => {
            upload.start(client);

            return settledNode(upload);
          }),
        ),
      ),
  });
