import type { ConnectCard, ConnectOgState } from "$lib/og/connectTypes";
import type { RecapCard } from "$lib/og/types";
import { Effect } from "effect";
import { render } from "svelte/server";
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "$lib/constants";
import ConnectOgCard from "$lib/og/ConnectOgCard.svelte";
import { connectStateCard } from "$lib/og/connectStateCard";
import ErrorOgCard from "$lib/og/ErrorOgCard.svelte";
import { makeOgAssetLoader } from "$lib/og/emoji";
import RecapOgCard from "$lib/og/RecapOgCard.svelte";
import { renderOgImage } from "$lib/og/renderOgImage";
import { loadOgFonts } from "./ogFonts";

// i18n-ignore: HTTP Cache-Control header value
export const CONNECT_OG_CACHE_CONTROL = "private, max-age=300";

const pngResponse = (png: Uint8Array<ArrayBuffer>) =>
  new Response(png, {
    headers: { "content-type": "image/png", "cache-control": CONNECT_OG_CACHE_CONTROL },
  });

const cardResponse = Effect.fn("shared.connect.og.cardImage")(function* (html: string) {
  const fonts = yield* loadOgFonts;
  const loadAdditionalAsset = yield* makeOgAssetLoader;

  const png = yield* renderOgImage({
    html,
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    fonts,
    loadAdditionalAsset,
  });

  return pngResponse(png);
});

export const connectCardResponse = Effect.fn("shared.connect.og.card")(function* (
  card: ConnectCard,
) {
  return yield* cardResponse(render(ConnectOgCard, { props: { card } }).body);
});

export const connectRecapCardResponse = Effect.fn("shared.connect.og.recapCard")(function* (
  card: RecapCard,
) {
  return yield* cardResponse(render(RecapOgCard, { props: { card } }).body);
});

export const connectStateResponse = Effect.fn("shared.connect.og.state")(function* (
  state: ConnectOgState,
) {
  const fonts = yield* loadOgFonts;

  const { body } = render(ErrorOgCard, { props: { card: connectStateCard(state) } });
  const png = yield* renderOgImage({
    html: body,
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    fonts,
  });

  return pngResponse(png);
});
