import type { ErrorCardId } from "$lib/og/types";
import { Effect } from "effect";
import { render } from "svelte/server";
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "$lib/constants";
import ErrorOgCard from "$lib/og/ErrorOgCard.svelte";
import { errorCard } from "$lib/og/errorCard";
import { renderOgImage } from "$lib/og/renderOgImage";
import { loadOgFonts } from "./ogFonts";

export const errorOgResponse = Effect.fn("shared.og.error")(function* (id: ErrorCardId) {
  const fonts = yield* loadOgFonts;

  const { body } = render(ErrorOgCard, { props: { card: errorCard(id) } });
  const png = yield* renderOgImage({
    html: body,
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    fonts,
  });

  return new Response(png, { headers: { "content-type": "image/png" } });
});
