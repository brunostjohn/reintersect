import type { ChatImportChannelRow, ChatImportRow } from "$lib/components/chatImport/types";
import type { PartnerAvailability, PartnerChannel, PartnerSource } from "./types";
import { Array, Option, Order } from "effect";

type SourceGroup = PartnerSource["groups"][number];

type SourceTeam = PartnerSource["sharedTeams"][number];

const PARTNER_ORDER = Order.combine(
  Order.mapInput(Order.boolean, ({ availability }: PartnerChannel) => availability !== "offered"),
  Order.mapInput(Order.string, ({ name }: PartnerChannel) => name),
);

const availabilityOf = (
  channel: ChatImportChannelRow,
  group: SourceGroup | undefined,
): PartnerAvailability => {
  if (group === undefined || !group.confirmed || channel.decision === "skip") return "left";
  if (channel.decision === "fold") return "folded";

  return group.channels.length > 1 || group.createSlug === null ? "shares" : "offered";
};

const identityOf = (
  [teamId, ...others]: Array.NonEmptyReadonlyArray<string>,
  teams: ReadonlyMap<string, SourceTeam>,
) => {
  const team = teams.get(teamId);

  return {
    teamId,
    name: team?.name?.trim() || null,
    iconUrl: team?.iconUrl ?? null,
    others: others.length,
  };
};

export const partnerChannels = ({ channels, groups, sharedTeams }: PartnerSource) => {
  const groupsById = new Map(Array.map(groups, (group) => [group.id, group] as const));
  const teams = new Map(Array.map(sharedTeams, (team) => [team.sourceWorkspaceId, team] as const));
  const entries = Array.filterMap(channels, (channel) => {
    const teamIds = channel.sharedWithTeamIds;

    if (!Array.isNonEmptyReadonlyArray(teamIds)) return Option.none();

    const group = channel.groupId === null ? undefined : groupsById.get(channel.groupId);
    const availability = availabilityOf(channel, group);
    const placed = group !== undefined && availability !== "left";

    return Option.some<PartnerChannel>({
      id: channel.id,
      name: channel.name,
      partner: identityOf(teamIds, teams),
      circle: placed ? { name: group.name, emoji: group.emoji, teamId: group.teamId } : null,
      availability,
      connected: channel.reconnectAfterImport,
      invitePostedAt: channel.connectInvitePostedAt,
    });
  });

  return Array.sort(entries, PARTNER_ORDER);
};

export const isOffered = ({ availability }: Pick<PartnerChannel, "availability">) =>
  availability === "offered";

export const circlesReady = (entries: readonly PartnerChannel[], chosen: readonly string[]) =>
  Array.every(entries, ({ id, circle }) => !Array.contains(chosen, id) || circle?.teamId != null);

export const connectChannelIds = (
  entries: readonly PartnerChannel[],
  switchedOff: ReadonlySet<string>,
) =>
  Array.filterMap(entries, ({ id, availability }) =>
    availability === "offered" && !switchedOff.has(id) ? Option.some(id) : Option.none(),
  );

export const offersPartners = (row: ChatImportRow | null | undefined) =>
  row?.wizardStep === "partners" || Array.some(row ? partnerChannels(row) : [], isOffered);
