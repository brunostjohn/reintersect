import type { ConnectViewPathOptions } from "@reintersect/effect/schema/permalinkUrls";
import { Array, Effect, Match } from "effect";
import { connectInviteOgState } from "$lib/connectOg";
import { connectGateCard, connectInviteCard, connectInvitePeople } from "$lib/og/connectCard";
import { readConnectInvite } from "./connectApi";
import { loadConnectOgImages } from "./connectOgImages";
import { connectCardResponse, connectStateResponse } from "./connectOgRender";
import { readConnectViewGate } from "./connectViewer";

const UNAVAILABLE_STATUS = 503;

const unavailableResponse = () =>
  Effect.succeed(new Response(null, { status: UNAVAILABLE_STATUS }));

export const connectViewOgResponse = Effect.fn("shared.connect.og.viewResponse")(
  function* ({ connectionId, key }: ConnectViewPathOptions) {
    const gate = yield* readConnectViewGate({ connectionId, key, purpose: "og" });

    if (gate.state === "rotated") return yield* connectStateResponse("linkInvalid");

    const images = yield* loadConnectOgImages([gate.hostWorkspaceLogoUrl]);

    return yield* connectCardResponse(connectGateCard(gate, images));
  },
  Effect.catchTags({
    SharedConnectLinkInvalidError: () => connectStateResponse("linkInvalid"),
    SharedConnectUnavailableError: unavailableResponse,
  }),
);

export const connectInviteOgResponse = Effect.fn("shared.connect.og.inviteResponse")(
  function* (token: string) {
    const invite = yield* readConnectInvite(token);

    return yield* Match.value(invite).pipe(
      Match.tag("closed", ({ reason }) => connectStateResponse(connectInviteOgState(reason))),
      Match.tag("open", (open) =>
        Effect.flatMap(
          loadConnectOgImages([
            open.hostWorkspaceLogoUrl,
            ...Array.map(connectInvitePeople(open), ({ avatarUrl }) => avatarUrl),
          ]),
          (images) => connectCardResponse(connectInviteCard(open, images)),
        ),
      ),
      Match.exhaustive,
    );
  },
  Effect.catchTags({
    SharedConnectInviteInvalidError: ({ reason }) =>
      connectStateResponse(connectInviteOgState(reason)),
    SharedConnectUnavailableError: unavailableResponse,
  }),
);
