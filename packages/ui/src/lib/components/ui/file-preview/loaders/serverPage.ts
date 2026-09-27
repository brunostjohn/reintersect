import { Effect } from "effect";
import { FilePreviewFetchError } from "#lib/components/ui/file-preview/errors.js";

export const loadServerPage = (src: string) =>
  Effect.async<{ src: string; width: number; height: number }, FilePreviewFetchError>((resume) => {
    const image = new Image();
    image.onload = () =>
      resume(Effect.succeed({ src, width: image.naturalWidth, height: image.naturalHeight }));
    image.onerror = () => resume(Effect.fail(new FilePreviewFetchError({ stage: "object" })));
    image.src = src;

    return Effect.sync(() => {
      image.onload = null;
      image.onerror = null;
    });
  });
