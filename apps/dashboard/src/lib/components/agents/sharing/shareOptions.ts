import type {
  ShareCircleGrant,
  ShareCircleMembership,
  ShareMemberGrant,
  ShareOrgMember,
  ShareOwner,
  StagedCircleShare,
  StagedMemberShare,
  StagedShare,
} from "./types";

const SHARE_RESULT_LIMIT = 6;

export const SHARE_PEOPLE_QUERY_LIMIT = SHARE_RESULT_LIMIT + 10;

const stagedMemberKey = (memberId: string) => `member-${memberId}`;
const stagedCircleKey = (teamId: string) => `circle-${teamId}`;
export const stagedShareKey = (entry: StagedShare) =>
  entry.kind === "member" ? stagedMemberKey(entry.memberId) : stagedCircleKey(entry.teamId);

export const searchTerms = (search: string) =>
  search.trim().toLowerCase().split(/\s+/).filter(Boolean);

const matchesSearch = (name: string, terms: readonly string[]) => {
  const lowered = name.toLowerCase();

  return terms.every((term) => lowered.includes(term));
};

interface ShareablePeopleOptions {
  members: readonly ShareOrgMember[];
  staged: ReadonlyMap<string, StagedShare>;
  grantedMemberIds: ReadonlySet<string>;
  ownerMemberId: string | undefined;
  currentMemberId: string;
}

export const shareablePeople = ({
  members,
  staged,
  grantedMemberIds,
  ownerMemberId,
  currentMemberId,
}: ShareablePeopleOptions) =>
  members
    .filter(
      (member) =>
        member.user &&
        member.id !== ownerMemberId &&
        member.id !== currentMemberId &&
        !grantedMemberIds.has(member.id) &&
        !staged.has(stagedMemberKey(member.id)),
    )
    .slice(0, SHARE_RESULT_LIMIT)
    .map(
      (member): StagedMemberShare => ({
        kind: "member",
        memberId: member.id,
        user: member.user ?? null,
      }),
    );

interface ShareableCirclesOptions {
  memberships: readonly ShareCircleMembership[];
  staged: ReadonlyMap<string, StagedShare>;
  grantedTeamIds: ReadonlySet<string>;
  terms: readonly string[];
}

export const shareableCircles = ({
  memberships,
  staged,
  grantedTeamIds,
  terms,
}: ShareableCirclesOptions) =>
  memberships
    .flatMap(({ team }) => (team === undefined ? [] : [team]))
    .filter(
      (team) =>
        !(grantedTeamIds.has(team.id) || staged.has(stagedCircleKey(team.id))) &&
        (terms.length === 0 || matchesSearch(team.name, terms)),
    )
    .slice(0, SHARE_RESULT_LIMIT)
    .map(
      (team): StagedCircleShare => ({
        kind: "circle",
        teamId: team.id,
        name: team.name,
        emoji: team.emoji ?? null,
      }),
    );

interface AlreadySharedOptions {
  owner: ShareOwner | undefined;
  circleGrants: readonly ShareCircleGrant[];
  memberGrants: readonly ShareMemberGrant[];
  terms: readonly string[];
}

export const alreadySharedMatches = ({
  owner,
  circleGrants,
  memberGrants,
  terms,
}: AlreadySharedOptions): StagedShare[] => {
  if (terms.length === 0) return [];

  const ownerEntry: StagedShare[] =
    owner?.user && matchesSearch(owner.user.name, terms)
      ? [{ kind: "member", memberId: owner.id, user: owner.user }]
      : [];
  const circleEntries = circleGrants.flatMap((grant): StagedShare[] =>
    grant.team && matchesSearch(grant.team.name, terms)
      ? [
          {
            kind: "circle",
            teamId: grant.teamId,
            name: grant.team.name,
            emoji: grant.team.emoji ?? null,
          },
        ]
      : [],
  );
  const memberEntries = memberGrants.flatMap((grant): StagedShare[] =>
    grant.member?.user && matchesSearch(grant.member.user.name, terms)
      ? [{ kind: "member", memberId: grant.memberId, user: grant.member.user }]
      : [],
  );

  return [...ownerEntry, ...circleEntries, ...memberEntries];
};
