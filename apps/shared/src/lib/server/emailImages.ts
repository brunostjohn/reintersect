import { Effect } from "effect";
import { render } from "svelte/server";
import {
  EMAIL_FACE_PIXELS,
  EMAIL_IMAGE_CACHE_CONTROL,
  EMAIL_NO_INITIALS,
  EMAIL_WORKSPACE_PIXELS,
} from "$lib/emailImages";
import { facehashFace } from "$lib/og/facesCard";
import OgFace from "$lib/og/OgFace.svelte";
import { renderOgImage } from "$lib/og/renderOgImage";
import { workspaceTileHtml } from "$lib/og/workspaceTile";
import { loadOgFonts } from "./ogFonts";

interface EmailImageOptions {
  readonly seed: string;
  readonly initials: string;
}

interface PngResponseOptions {
  readonly html: string;
  readonly size: number;
}

const pngResponse = Effect.fn("shared.email.png")(function* ({ html, size }: PngResponseOptions) {
  const fonts = yield* loadOgFonts;

  const png = yield* renderOgImage({ html, width: size, height: size, fonts });

  return new Response(png, {
    headers: { "content-type": "image/png", "cache-control": EMAIL_IMAGE_CACHE_CONTROL },
  });
});

const visibleInitials = (initials: string) => (initials === EMAIL_NO_INITIALS ? "" : initials);

export const emailFaceResponse = Effect.fn("shared.email.face")(function* ({
  seed,
  initials,
}: EmailImageOptions) {
  const face = facehashFace({ key: seed, initials: visibleInitials(initials) });
  const { body } = render(OgFace, { props: { face, size: EMAIL_FACE_PIXELS, accent: false } });

  return yield* pngResponse({ html: body, size: EMAIL_FACE_PIXELS });
});

export const emailWorkspaceResponse = Effect.fn("shared.email.workspace")(function* ({
  seed,
  initials,
}: EmailImageOptions) {
  return yield* pngResponse({
    html: workspaceTileHtml({
      seed,
      initials: visibleInitials(initials),
      size: EMAIL_WORKSPACE_PIXELS,
    }),
    size: EMAIL_WORKSPACE_PIXELS,
  });
});
