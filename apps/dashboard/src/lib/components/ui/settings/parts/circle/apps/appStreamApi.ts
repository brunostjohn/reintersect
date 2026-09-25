import type { AppStreamDelivery } from "./appStreamFormSchema";
import { Effect } from "effect";
import { APIClient } from "$lib/effect";

interface AppStreamOptions {
  readonly slug: string;
  readonly streamId: string;
}

interface CreateAppStreamOptions {
  readonly slug: string;
  readonly name: string;
  readonly delivery: AppStreamDelivery;
  readonly avatarToolkitSlug?: string;
}

interface UploadAppStreamAvatarOptions extends AppStreamOptions {
  readonly file: File;
}

export const getAppStreamUrl = Effect.fn("appStreams.getUrl")(function* ({
  slug,
  streamId,
}: AppStreamOptions) {
  const client = yield* APIClient;
  const { url } = yield* client.AppStreams.getAppStreamUrl({ path: { slug, id: streamId } });

  return url;
});

export const createAppStream = Effect.fn("appStreams.create")(function* ({
  slug,
  ...payload
}: CreateAppStreamOptions) {
  const client = yield* APIClient;

  return yield* client.AppStreams.createAppStream({ path: { slug }, payload });
});

export const rotateAppStreamUrl = Effect.fn("appStreams.rotateUrl")(function* ({
  slug,
  streamId,
}: AppStreamOptions) {
  const client = yield* APIClient;
  const { url } = yield* client.AppStreams.rotateAppStreamSecret({
    path: { slug, id: streamId },
  });

  return url;
});

export const uploadAppStreamAvatar = Effect.fn("appStreams.uploadAvatar")(function* ({
  slug,
  streamId,
  file,
}: UploadAppStreamAvatarOptions) {
  const client = yield* APIClient;

  const payload = new FormData();
  payload.append("avatar", file);

  const { avatarKey } = yield* client.AppStreams.uploadAppStreamAvatar({
    path: { slug, id: streamId },
    payload,
  });

  return avatarKey;
});
