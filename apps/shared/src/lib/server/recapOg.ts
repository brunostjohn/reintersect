import { Effect } from "effect";
import { recapCard, recapCardPeople } from "$lib/og/recapCard";
import { emptyOgResponse, facesCardResponse } from "./facesOg";
import { loadOgCardImages } from "./ogImages";
import { readSharedRecap } from "./recapApi";

export const recapOgResponse = Effect.fn("shared.og.response")(
  function* (token: string) {
    const recap = yield* readSharedRecap(token);
    const images = yield* loadOgCardImages({
      people: recapCardPeople(recap.participants),
      logo: {
        image: recap.call.workspaceLogo,
        imageTransformedAt: recap.call.workspaceLogoTransformedAt,
      },
    });

    return yield* facesCardResponse(recapCard(recap, images));
  },
  Effect.catchTags({
    SharedRecapMissingError: () => Effect.succeed(emptyOgResponse(404)),
    SharedRecapNotReadyError: () => Effect.succeed(emptyOgResponse(503)),
    SharedRecapUnavailableError: () => Effect.succeed(emptyOgResponse(503)),
  }),
);
