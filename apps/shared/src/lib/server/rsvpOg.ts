import { Effect } from "effect";
import { inviteCard } from "$lib/og/inviteCard";
import { emptyOgResponse, facesCardResponse } from "./facesOg";
import { loadOgCardImages } from "./ogImages";
import { readSharedRsvp } from "./rsvpApi";

export const rsvpOgResponse = Effect.fn("shared.rsvp.og")(
  function* (token: string) {
    const rsvp = yield* readSharedRsvp(token);
    const images = yield* loadOgCardImages({
      people: [rsvp.inviter],
      logo: {
        image: rsvp.call.workspaceLogo,
        imageTransformedAt: rsvp.call.workspaceLogoTransformedAt,
      },
    });

    return yield* facesCardResponse(inviteCard(rsvp, images));
  },
  Effect.catchTags({
    SharedRsvpMissingError: () => Effect.succeed(emptyOgResponse(404)),
    SharedRsvpUnavailableError: () => Effect.succeed(emptyOgResponse(503)),
  }),
);
