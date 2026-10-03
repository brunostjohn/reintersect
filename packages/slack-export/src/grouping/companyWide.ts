import type { ChannelFeatures, FeatureSet } from "./types.ts";
import { Array, HashSet, pipe } from "effect";
import {
  COMPANY_WIDE_MIN_HUMANS,
  COMPANY_WIDE_MISSED_TEAMS,
  COMPANY_WIDE_SHARE,
  COMPANY_WIDE_TEAM_SHARE,
} from "./constants.ts";

const TEAM_CHANNEL_MIN_HUMANS = 3;

export const companyWideChannels = ({ features, humanPeopleCount }: FeatureSet) => {
  const [others, crowded] = Array.partition(
    Array.filter(features, (feature) => feature.role === "graph" || feature.role === "fold"),
    (feature) =>
      feature.humanMembers.length >= COMPANY_WIDE_MIN_HUMANS &&
      feature.humanMembers.length > COMPANY_WIDE_SHARE * humanPeopleCount,
  );
  const teams = Array.filter(
    others,
    (feature) => feature.role === "graph" && feature.humanMembers.length >= TEAM_CHANNEL_MIN_HUMANS,
  );
  const reachesTeams = (feature: ChannelFeatures) => {
    const humans = HashSet.fromIterable(feature.humanMembers);
    const missed = Array.filter(
      teams,
      (team) =>
        Array.filter(team.humanMembers, (human) => HashSet.has(humans, human)).length <
        COMPANY_WIDE_TEAM_SHARE * team.humanMembers.length,
    );

    return missed.length <= COMPANY_WIDE_MISSED_TEAMS * teams.length;
  };

  return pipe(
    Array.filter(crowded, reachesTeams),
    Array.map((feature) => feature.index),
    HashSet.fromIterable,
  );
};
