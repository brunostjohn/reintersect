import type { RecapCard } from "$lib/og/types";
import { Effect } from "effect";
import { render } from "svelte/server";
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "$lib/constants";
import { makeOgAssetLoader } from "$lib/og/emoji";
import RecapOgCard from "$lib/og/RecapOgCard.svelte";
import { renderOgImage } from "$lib/og/renderOgImage";
import { loadOgFonts } from "./ogFonts";

export const emptyOgResponse = (status: number) => new Response(null, { status });

export const facesCardResponse = Effect.fn("shared.og.facesCard")(function* (card: RecapCard) {
  const fonts = yield* loadOgFonts;
  const loadAdditionalAsset = yield* makeOgAssetLoader;

  const { body } = render(RecapOgCard, { props: { card } });
  const png = yield* renderOgImage({
    html: body,
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    fonts,
    loadAdditionalAsset,
  });

  return new Response(png, { headers: { "content-type": "image/png" } });
});
