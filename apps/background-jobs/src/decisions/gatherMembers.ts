import type { ProjectedSegment } from "@reintersect/tiptap/isomorphic/projection";
import { type ActorIdentityRow, PrismaService } from "@reintersect/database";
import { actorIdentity, userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { loadActiveMemberNames } from "#ai/memberNames";
import { resolveDecisionMemberNames } from "#decisions/memberNames";

interface MemberReference {
  readonly memberId: string;
  readonly displayName: string;
  readonly firstName?: string;
  readonly kind?: "app";
}

interface NamedMember {
  readonly id: string;
  readonly user: {
    readonly firstName: string | null;
    readonly lastName: string | null;
    readonly name: string;
  };
}

const memberNames = (member: NamedMember) => {
  const displayName = userDisplayName(member.user);

  return { displayName, firstName: member.user.firstName?.trim() || displayName };
};

const DISPLAY_NAME_MAX_LENGTH = 200;

const authorReference = (author: ActorIdentityRow) => {
  const identity = actorIdentity(author);

  return Option.match(identity.memberId, {
    onNone: () => ({
      memberId: identity.id,
      displayName: identity.name,
      kind: "app" as const,
    }),
    onSome: (memberId) => ({
      memberId,
      displayName: identity.name,
      firstName: identity.firstName,
    }),
  });
};

const isMissingName = (member: NamedMember) =>
  member.user.name.trim() === "" || (member.user.firstName?.trim() ?? "") === "";

const mentionedMemberId = (segment: ProjectedSegment): Option.Option<string> =>
  segment.type === "mention" && segment.attrs.itemType === "person"
    ? Option.some(segment.attrs.id)
    : Option.none();

const uniqueMembers = (members: readonly MemberReference[]) =>
  Array.dedupeWith(members, (left, right) => left.memberId === right.memberId);

interface GatherDecisionMembersOptions {
  readonly organizationId: string;
  readonly postId: string;
  readonly authors: readonly ActorIdentityRow[];
  readonly messageSegments: readonly (readonly ProjectedSegment[])[];
  readonly requestedByMemberId: string;
  readonly reactorMemberIds: readonly string[];
}

export const gatherDecisionMembers = Effect.fn("decision.gatherMembers")(function* ({
  organizationId,
  postId,
  authors,
  messageSegments,
  requestedByMemberId,
  reactorMemberIds,
}: GatherDecisionMembersOptions) {
  const db = yield* PrismaService;
  const authorMembers = Array.map(authors, authorReference);

  const lookupMemberIds = pipe(
    Array.flatten(messageSegments),
    Array.filterMap(mentionedMemberId),
    Array.append(requestedByMemberId),
    Array.appendAll(reactorMemberIds),
    HashSet.fromIterable,
    Array.fromIterable,
  );
  const fetchedMembers = yield* Effect.if(lookupMemberIds.length === 0, {
    onTrue: () => Effect.succeed([]),
    onFalse: () =>
      db.member.findMany({
        where: {
          id: { in: lookupMemberIds },
          organizationId,
        },
        include: { user: true },
      }),
  });
  const knownMembers = uniqueMembers([
    ...authorMembers,
    ...Array.map(fetchedMembers, (member) => ({
      memberId: member.id,
      ...memberNames(member),
    })),
  ]);
  const membersMissingNames = pipe(
    [
      ...Array.filterMap(authors, (author) => Option.fromNullable(author.member)),
      ...fetchedMembers,
    ],
    Array.filter(isMissingName),
    Array.map((author) => author.id),
    Array.dedupe,
  );

  if (Array.isNonEmptyReadonlyArray(membersMissingNames)) {
    yield* Effect.logWarning("Decision conversation member is missing a name").pipe(
      Effect.annotateLogs({ memberIds: membersMissingNames, postId }),
    );
  }

  const named = resolveDecisionMemberNames({
    messageSegments,
    knownMemberIds: Array.map(knownMembers, (member) => member.memberId),
    candidates: yield* loadActiveMemberNames({ organizationId }),
  });
  const memberNameMatches = Array.filter(
    named.memberNameMatches,
    ({ name }) => name.length <= DISPLAY_NAME_MAX_LENGTH,
  );
  const ambiguousMemberNames = Array.filter(
    named.ambiguousNames,
    (name) => name.length <= DISPLAY_NAME_MAX_LENGTH,
  );
  const members = Array.map(uniqueMembers([...knownMembers, ...named.membersToAdd]), (member) => ({
    ...member,
    displayName: member.displayName.slice(0, DISPLAY_NAME_MAX_LENGTH),
    ...Option.match(Option.fromNullable(member.firstName), {
      onNone: () => ({}),
      onSome: (firstName) => ({ firstName: firstName.slice(0, DISPLAY_NAME_MAX_LENGTH) }),
    }),
  }));

  return {
    members,
    memberNameMatches,
    ambiguousMemberNames,
  };
});
