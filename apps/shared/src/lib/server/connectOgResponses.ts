import type {
  ConnectCallRecapPathOptions,
  ConnectConversationPathOptions,
  ConnectViewPathOptions,
} from "@reintersect/effect/schema/permalinkUrls";
import type { ConnectCardPerson } from "$lib/og/connectCardParts";
import { Array, Effect, Match, Option } from "effect";
import { connectInviteOgState } from "$lib/connectOg";
import {
  connectCircleCard,
  connectCirclePeople,
  connectConversationCard,
  connectConversationPeople,
  connectInviteCard,
  connectInvitePeople,
  connectReplyCard,
  connectReplyPeople,
} from "$lib/og/connectCard";
import { connectCardPeer } from "$lib/og/connectCardParts";
import { recapCard, recapCardPeople } from "$lib/og/recapCard";
import {
  readConnectCallRecap,
  readConnectCircle,
  readConnectConversation,
  readConnectInvite,
  readConnectReply,
} from "./connectApi";
import { loadConnectOgImages } from "./connectOgImages";
import {
  connectCardResponse,
  connectRecapCardResponse,
  connectStateResponse,
} from "./connectOgRender";
import { loadOgCardImages } from "./ogImages";

const UNAVAILABLE_STATUS = 503;

const unavailableResponse = () =>
  Effect.succeed(new Response(null, { status: UNAVAILABLE_STATUS }));

interface CardImageSources {
  readonly logos: ReadonlyArray<string | null>;
  readonly people: ReadonlyArray<ConnectCardPerson>;
}

const loadCardImages = ({ logos, people }: CardImageSources) =>
  loadConnectOgImages([...logos, ...Array.map(people, ({ avatarUrl }) => avatarUrl)]);

export const connectCircleOgResponse = Effect.fn("shared.connect.og.circleResponse")(
  function* (view: ConnectViewPathOptions) {
    const circle = yield* readConnectCircle(view);

    const images = yield* loadCardImages({
      logos: [
        circle.hostWorkspaceLogoUrl,
        ...Option.toArray(Option.map(connectCardPeer(circle.peers), ({ avatarUrl }) => avatarUrl)),
      ],
      people: connectCirclePeople(circle),
    });

    return yield* connectCardResponse(connectCircleCard(circle, images));
  },
  Effect.catchTags({
    SharedConnectLinkInvalidError: () => connectStateResponse("linkInvalid"),
    SharedConnectUnavailableError: unavailableResponse,
  }),
);

export interface ConnectConversationOgOptions extends ConnectConversationPathOptions {
  readonly replyId: Option.Option<string>;
}

export const connectConversationOgResponse = Effect.fn("shared.connect.og.conversationResponse")(
  function* ({ replyId, ...path }: ConnectConversationOgOptions) {
    const [circle, conversation, reply] = yield* Effect.all(
      [
        readConnectCircle({ connectionId: path.connectionId, key: path.key }),
        readConnectConversation(path),
        Effect.map(
          Effect.transposeMapOption(replyId, (id) => readConnectReply({ ...path, replyId: id })),
          Option.flatten,
        ),
      ],
      { concurrency: 3 },
    );
    const logos = [circle.hostWorkspaceLogoUrl];

    return yield* Option.match(reply, {
      onNone: () => {
        const source = { circle, conversation };

        return Effect.flatMap(
          loadCardImages({ logos, people: connectConversationPeople(source) }),
          (images) => connectCardResponse(connectConversationCard(source, images)),
        );
      },
      onSome: (row) => {
        const source = { circle, conversation, reply: row };

        return Effect.flatMap(
          loadCardImages({ logos, people: connectReplyPeople(source) }),
          (images) => connectCardResponse(connectReplyCard(source, images)),
        );
      },
    });
  },
  Effect.catchTags({
    SharedConnectLinkInvalidError: () => connectStateResponse("linkInvalid"),
    SharedConnectConversationMissingError: () => connectStateResponse("conversationMissing"),
    SharedConnectUnavailableError: unavailableResponse,
  }),
);

export const connectCallOgResponse = Effect.fn("shared.connect.og.callResponse")(
  function* (path: ConnectCallRecapPathOptions) {
    const recap = yield* readConnectCallRecap(path);
    const images = yield* loadOgCardImages({
      people: recapCardPeople(recap.participants),
      logo: {
        image: recap.call.workspaceLogo,
        imageTransformedAt: recap.call.workspaceLogoTransformedAt,
      },
    });

    return yield* connectRecapCardResponse(recapCard(recap, images));
  },
  Effect.catchTags({
    SharedConnectLinkInvalidError: () => connectStateResponse("linkInvalid"),
    SharedConnectCallMissingError: () => connectStateResponse("callMissing"),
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
          loadCardImages({
            logos: [open.hostWorkspaceLogoUrl],
            people: connectInvitePeople(open),
          }),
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
