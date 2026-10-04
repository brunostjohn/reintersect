import type { ConnectInviteInfo } from "@reintersect/effect/schema/connect";
import type {
  ConnectViewCircle,
  ConnectViewConversation,
  ConnectViewReplyRow,
} from "@reintersect/effect/schema/connectView";
import type { ConnectCard, ConnectCardImages } from "./connectTypes";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { connectCircleLabel } from "$lib/connectOg";
import {
  archivedFact,
  connectCardAuthor,
  connectCardFace,
  connectCardPeer,
  connectCardPeople,
  connectCardTile,
  connectCircleHeader,
  connectFact,
  conversationFacts,
  countFact,
  hostTileSource,
  peerTileSource,
} from "./connectCardParts";
import { connectExcerpt } from "./connectExcerpt";
import { markDots } from "./facesCard";

const CIRCLE_FACT_LIMIT = 2;

export type ConnectOpenInvite = Extract<ConnectInviteInfo, { readonly _tag: "open" }>;

export interface ConnectConversationCardSource {
  readonly circle: ConnectViewCircle;
  readonly conversation: ConnectViewConversation;
}

export interface ConnectReplyCardSource extends ConnectConversationCardSource {
  readonly reply: ConnectViewReplyRow;
}

export const connectCirclePeople = (circle: ConnectViewCircle) =>
  connectCardPeople([...circle.recentAuthors, ...circle.members]);

export const connectConversationPeople = ({ conversation }: ConnectConversationCardSource) =>
  connectCardPeople([conversation.author, ...conversation.participants]);

export const connectReplyPeople = ({ conversation, reply }: ConnectReplyCardSource) =>
  connectCardPeople([reply.author, conversation.author, ...conversation.participants]);

export const connectInvitePeople = ({ invitedBy }: ConnectOpenInvite) =>
  Option.toArray(Option.fromNullable(invitedBy));

export const connectCircleCard = (circle: ConnectViewCircle, images: ConnectCardImages) => {
  const peer = connectCardPeer(circle.peers);
  const tile = connectCardTile(images);

  return {
    header: {
      tiles: Array.map(
        [hostTileSource(circle), ...Option.toArray(Option.map(peer, peerTileSource))],
        tile,
      ),
      label: null,
    },
    context: null,
    title: connectCircleLabel(circle),
    titleSize: "display",
    author: null,
    body: Option.match(peer, {
      onNone: () => m.connect_og_circle_shared({ host: circle.hostWorkspaceName }),
      onSome: ({ name }) =>
        m.connect_og_circle_shared_with({ host: circle.hostWorkspaceName, peer: name }),
    }),
    facts: Array.take(
      Array.getSomes([
        archivedFact(circle),
        countFact({ count: circle.conversationCount, format: m.connect_viewer_conversation_count }),
        countFact({ count: circle.decisionCount, format: m.connect_viewer_decision_count }),
      ]),
      CIRCLE_FACT_LIMIT,
    ),
    dots: markDots(Array.map(connectCirclePeople(circle), connectCardFace(images))),
  } satisfies ConnectCard;
};

export const connectConversationCard = (
  source: ConnectConversationCardSource,
  images: ConnectCardImages,
) =>
  ({
    header: connectCircleHeader(source.circle, images),
    context: null,
    title: source.conversation.title,
    titleSize: "headline",
    author: connectCardAuthor(images)(source.conversation.author),
    body: Option.getOrNull(connectExcerpt(source.conversation.content)),
    facts: conversationFacts(source.conversation),
    dots: markDots(Array.map(connectConversationPeople(source), connectCardFace(images))),
  }) satisfies ConnectCard;

const replyFocus = ({ conversation, reply }: ConnectReplyCardSource) =>
  Option.match(connectExcerpt(reply.content), {
    onNone: () => ({ context: null, title: conversation.title, titleSize: "headline" as const }),
    onSome: (text) => ({
      context: m.connect_og_reply_to({ title: conversation.title }),
      title: m.connect_og_reply_quote({ text }),
      titleSize: "quote" as const,
    }),
  });

export const connectReplyCard = (source: ConnectReplyCardSource, images: ConnectCardImages) =>
  ({
    header: connectCircleHeader(source.circle, images),
    ...replyFocus(source),
    author: connectCardAuthor(images)(source.reply.author),
    body: null,
    facts: conversationFacts(source.conversation),
    dots: markDots(Array.map(connectReplyPeople(source), connectCardFace(images))),
  }) satisfies ConnectCard;

const slackFact = (paths: ConnectOpenInvite["paths"]) =>
  Option.map(
    Option.liftPredicate(paths, (available) => Array.contains(available, "slack")),
    () => connectFact(m.connect_og_works_with_slack()),
  );

export const connectInviteCard = (invite: ConnectOpenInvite, images: ConnectCardImages) =>
  ({
    header: {
      tiles: [
        connectCardTile(images)({
          key: invite.hostOrganizationId ?? invite.connectionId,
          name: invite.hostWorkspaceName,
          logoUrl: invite.hostWorkspaceLogoUrl,
          badge: null,
        }),
      ],
      label: invite.hostWorkspaceName,
    },
    context: null,
    title: connectCircleLabel(invite),
    titleSize: "display",
    author: null,
    body: Option.match(Option.fromNullable(invite.invitedBy), {
      onNone: () => m.connect_og_invited_by_workspace({ workspace: invite.hostWorkspaceName }),
      onSome: ({ name }) => m.connect_og_invited_by({ inviter: name }),
    }),
    facts: Option.toArray(slackFact(invite.paths)),
    dots: markDots(Array.map(connectInvitePeople(invite), connectCardFace(images))),
  }) satisfies ConnectCard;
