import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

const PEOPLE_RESULT_LIMIT = 6;

type Conversation = NonNullable<QueryResultType<typeof queries.ai.conversation>>;
type OrgMember = QueryResultType<typeof queries.orgs.orgMembers>[number];
type CircleMembership = QueryResultType<typeof queries.circles.myCircles>[number];

export interface ShareUser {
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  image?: string | null;
}

export type StagedShare =
  | { kind: "member"; memberId: string; user: ShareUser | null }
  | { kind: "circle"; teamId: string; name: string; emoji: string | null };

export const stagedShareKey = (entry: StagedShare) =>
  entry.kind === "member" ? `member-${entry.memberId}` : `circle-${entry.teamId}`;

export const searchTerms = (search: string) =>
  search.trim().toLowerCase().split(/\s+/).filter(Boolean);

const matchesSearch = (name: string | null | undefined, terms: readonly string[]) =>
  terms.every((term) => (name ?? "").toLowerCase().includes(term));

interface ShareablePeopleOptions {
  members: readonly OrgMember[];
  staged: ReadonlyMap<string, StagedShare>;
  conversation: Conversation;
  myMemberId: string | undefined;
}

export const shareablePeople = ({
  members,
  staged,
  conversation,
  myMemberId,
}: ShareablePeopleOptions): StagedShare[] => {
  const granted = new Set(conversation.sharedWithMembers.map((grant) => grant.memberId));
  return members
    .filter(
      (member) =>
        member.user &&
        member.id !== conversation.memberId &&
        member.id !== myMemberId &&
        !granted.has(member.id) &&
        !staged.has(`member-${member.id}`),
    )
    .slice(0, PEOPLE_RESULT_LIMIT)
    .map((member) => ({ kind: "member", memberId: member.id, user: member.user ?? null }));
};

interface ShareableCirclesOptions {
  memberships: readonly CircleMembership[];
  staged: ReadonlyMap<string, StagedShare>;
  conversation: Conversation;
  terms: readonly string[];
}

export const shareableCircles = ({
  memberships,
  staged,
  conversation,
  terms,
}: ShareableCirclesOptions): StagedShare[] => {
  const granted = new Set(conversation.sharedWithCircles.map((grant) => grant.teamId));
  return memberships.flatMap(({ team }) =>
    team &&
    !granted.has(team.id) &&
    !staged.has(`circle-${team.id}`) &&
    matchesSearch(team.name, terms)
      ? [{ kind: "circle", teamId: team.id, name: team.name, emoji: team.emoji ?? null }]
      : [],
  );
};

export const alreadySharedMatches = (
  conversation: Conversation,
  terms: readonly string[],
): StagedShare[] => {
  if (terms.length === 0) return [];
  const owner: StagedShare[] =
    conversation.member?.user && matchesSearch(conversation.member.user.name, terms)
      ? [{ kind: "member", memberId: conversation.memberId, user: conversation.member.user }]
      : [];
  const circles = conversation.sharedWithCircles.flatMap((grant): StagedShare[] =>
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
  const members = conversation.sharedWithMembers.flatMap((grant): StagedShare[] =>
    grant.member?.user && matchesSearch(grant.member.user.name, terms)
      ? [{ kind: "member", memberId: grant.memberId, user: grant.member.user }]
      : [],
  );
  return [...owner, ...circles, ...members];
};
