import type { ConnectInviteInfo } from "@reintersect/effect/schema/connect";
import type { ConnectViewGate } from "@reintersect/effect/schema/connectView";
import type { ConnectCard, ConnectCardImages } from "./connectTypes";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { connectCircleLabel, connectGateLine } from "$lib/connectOg";
import { connectCardFace, connectCardTile, connectFact } from "./connectCardParts";
import { markDots } from "./facesCard";

export type ConnectOpenInvite = Extract<ConnectInviteInfo, { readonly _tag: "open" }>;

export const connectInvitePeople = ({ invitedBy }: ConnectOpenInvite) =>
  Option.toArray(Option.fromNullable(invitedBy));

export const connectGateCard = (gate: ConnectViewGate, images: ConnectCardImages) =>
  ({
    header: {
      tiles: [
        connectCardTile(images)({
          key: gate.hostWorkspaceName,
          name: gate.hostWorkspaceName,
          logoUrl: gate.hostWorkspaceLogoUrl,
          badge: gate.provider,
        }),
      ],
      label: gate.hostWorkspaceName,
    },
    title: connectGateLine(gate.provider),
    body: null,
    facts: gate.state === "ended" ? [connectFact(m.connect_og_archived())] : [],
    dots: markDots([]),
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
    title: connectCircleLabel(invite),
    body: Option.match(Option.fromNullable(invite.invitedBy), {
      onNone: () => m.connect_og_invited_by_workspace({ workspace: invite.hostWorkspaceName }),
      onSome: ({ name }) => m.connect_og_invited_by({ inviter: name }),
    }),
    facts: Option.toArray(slackFact(invite.paths)),
    dots: markDots(Array.map(connectInvitePeople(invite), connectCardFace(images))),
  }) satisfies ConnectCard;
