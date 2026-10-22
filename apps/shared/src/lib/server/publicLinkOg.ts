import type { PublicLinkEncoded } from "@reintersect/effect/types/publicLink";
import type { PublicLinkRoute } from "$lib/publicLinks/types";
import { kindOfSegment } from "@reintersect/effect/schema/permalinkUrls";
import { PublicLinkSchema } from "@reintersect/effect/types/publicLink";
import { Array, Effect, Option, Schema, String } from "effect";
import { render } from "svelte/server";
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "$lib/constants";
import { makeOgAssetLoader } from "$lib/og/emoji";
import { emojiAccent } from "$lib/og/emojiAccent";
import PublicLinkOgCard from "$lib/og/PublicLinkOgCard.svelte";
import { publicLinkOgCard } from "$lib/og/publicLinkCard";
import { publicLinkOgPeople } from "$lib/og/publicLinkOgPeople";
import { renderOgImage } from "$lib/og/renderOgImage";
import { loadConnectOgImages } from "./connectOgImages";
import { emptyOgResponse } from "./facesOg";
import { loadOgEmojiFont } from "./ogEmoji";
import { loadOgFonts, loadOgTextMeasure } from "./ogFonts";
import { readSharedPublicLink } from "./publicLinkApi";

const postCircleEmoji = (link: PublicLinkEncoded) =>
  Option.flatMap(Option.fromNullable(link.kind === "post" ? link.circle : null), ({ emoji }) =>
    Option.filter(Option.map(Option.fromNullable(emoji), String.trim), String.isNonEmpty),
  );

export const publicLinkOgResponse = Effect.fn("shared.publicLink.og")(
  function* ({ segment, token }: PublicLinkRoute) {
    const fonts = yield* loadOgFonts;
    const measure = yield* loadOgTextMeasure;
    const emojiFont = yield* loadOgEmojiFont;
    const loadAdditionalAsset = yield* makeOgAssetLoader;

    const kind = yield* Effect.orDie(kindOfSegment(segment));
    const link = yield* readSharedPublicLink({ kind, token }).pipe(
      Effect.flatMap(Schema.encode(PublicLinkSchema)),
    );
    const images = yield* loadConnectOgImages([
      link.workspace.logoUrl,
      ...Array.map(publicLinkOgPeople(link), ({ avatarUrl }) => avatarUrl),
    ]);
    const accent = yield* Effect.sync(() =>
      Option.getOrNull(
        Option.flatMap(postCircleEmoji(link), (emoji) => emojiAccent(emojiFont, emoji)),
      ),
    );

    const { body } = render(PublicLinkOgCard, {
      props: { card: publicLinkOgCard(link, { images, emojiAccent: accent, measure }) },
    });
    const png = yield* renderOgImage({
      html: body,
      width: OG_IMAGE_WIDTH,
      height: OG_IMAGE_HEIGHT,
      fonts,
      loadAdditionalAsset,
    });

    return new Response(png, { headers: { "content-type": "image/png" } });
  },
  Effect.catchTags({
    SharedPublicLinkMissingError: () => Effect.succeed(emptyOgResponse(404)),
    SharedPublicLinkUnavailableError: () => Effect.succeed(emptyOgResponse(503)),
    ParseError: (error) => Effect.die(error),
  }),
);
