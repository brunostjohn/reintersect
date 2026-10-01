import type { ProjectedSegment } from "@reintersect/tiptap/isomorphic/projection";
import type { MemberNameCandidate } from "#ai/types";
import { Array, HashSet } from "effect";
import { matchMemberNamesInText } from "#ai/memberNames";

export interface ResolveDecisionMemberNamesOptions {
  readonly messageSegments: ReadonlyArray<ReadonlyArray<ProjectedSegment>>;
  readonly knownMemberIds: ReadonlyArray<string>;
  readonly candidates: ReadonlyArray<MemberNameCandidate>;
}

export const resolveDecisionMemberNames = ({
  messageSegments,
  knownMemberIds,
  candidates,
}: ResolveDecisionMemberNamesOptions) => {
  const texts = Array.map(messageSegments, (segments) =>
    Array.map(segments, (segment) => (segment.type === "text" ? segment.text : "\u0000")).join(""),
  );
  const mentions = matchMemberNamesInText(texts, candidates);
  const known = HashSet.fromIterable(knownMemberIds);

  return {
    membersToAdd: Array.filter(mentions.members, ({ memberId }) => !HashSet.has(known, memberId)),
    ambiguousNames: mentions.ambiguousNames,
    memberNameMatches: mentions.memberNameMatches,
  };
};
