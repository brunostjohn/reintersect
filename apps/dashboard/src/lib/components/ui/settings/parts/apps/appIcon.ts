import { Effect } from "effect";
import { AppsRPCClient } from "$lib/effect";

interface SetAppIconImageOptions {
  readonly appId: string;
  readonly image: Blob | null;
}

export const setAppIconImage = Effect.fn("apps.setIconImage")(function* ({
  appId,
  image,
}: SetAppIconImageOptions) {
  const client = yield* AppsRPCClient;

  if (image === null) return yield* client.SetAppIcon({ appId, icon: null });

  const buffer = yield* Effect.promise(() => image.arrayBuffer());

  return yield* client.SetAppIcon({
    appId,
    icon: { contentType: image.type, bytes: new Uint8Array(buffer) },
  });
});
