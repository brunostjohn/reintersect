import type { MetInCallSource, MetInMemoSource, PersonEncounter, PersonMetInSource } from "./types";
import {
  callRecapPath,
  chatMessagePath,
  formatMessagePermalinkHash,
  personPath,
} from "@reintersect/effect/schema";
import { Array, Option, pipe, Schema, String } from "effect";
import { dmCallRecapHref } from "$lib/components/calls/callPaths";
import { callTitle, plainPostTitle } from "$lib/components/calls/callRecord";
import { sortEncounters } from "./personCardView";

interface EncounterOptions {
  readonly row: PersonMetInSource | undefined;
  readonly viewerId: string;
}

interface MemberPair {
  readonly first: string | null;
  readonly second: string | null;
}

const decodeHeadline = Schema.decodeUnknownOption(Schema.Struct({ headline: Schema.String }));

const otherMember = ({ first, second }: MemberPair, viewerId: string) =>
  Option.fromNullable(first === viewerId ? second : first);

const meetingTitle = (call: MetInCallSource) =>
  pipe(
    Option.fromNullable(call.post),
    Option.map((post) => callTitle(call, plainPostTitle(post.title, post.aiGeneratedTitle))),
    Option.orElse(() =>
      pipe(
        Option.fromNullable(call.title),
        Option.map(String.trim),
        Option.filter(String.isNonEmpty),
      ),
    ),
    Option.getOrNull,
  );

const meetingHref = (call: MetInCallSource, viewerId: string) =>
  pipe(
    Option.all({ team: Option.fromNullable(call.team), postId: Option.fromNullable(call.postId) }),
    Option.map(({ team, postId }) =>
      callRecapPath({ teamSlug: team.slug, postId, callId: call.id }),
    ),
    Option.orElse(() =>
      Option.map(
        otherMember({ first: call.dmMemberAId, second: call.dmMemberBId }, viewerId),
        (partnerMemberId) => dmCallRecapHref({ partnerMemberId, callId: call.id }),
      ),
    ),
    Option.getOrNull,
  );

const memoHref = (memo: MetInMemoSource, viewerId: string) =>
  pipe(
    Option.all({
      team: Option.fromNullable(memo.team),
      messageId: Option.fromNullable(memo.commentId),
    }),
    Option.map(({ team, messageId }) => chatMessagePath({ teamSlug: team.slug, messageId })),
    Option.orElse(() =>
      Option.flatMap(Option.fromNullable(memo.memberChatMessage), (message) =>
        Option.map(
          otherMember({ first: message.fromMemberId, second: message.toMemberId }, viewerId),
          (personId) => `${personPath({ personId })}${formatMessagePermalinkHash(message.id)}`,
        ),
      ),
    ),
    Option.getOrNull,
  );

const meetingEncounter = (call: MetInCallSource, viewerId: string): PersonEncounter => ({
  key: `meeting:${call.id}`,
  kind: "meeting",
  title: meetingTitle(call),
  at: call.startedAt ?? call.createdAt,
  href: meetingHref(call, viewerId),
});

const memoEncounter = (memo: MetInMemoSource, viewerId: string): PersonEncounter => ({
  key: `memo:${memo.id}`,
  kind: "memo",
  title: Option.getOrNull(Option.map(decodeHeadline(memo.summary), ({ headline }) => headline)),
  at: memo.createdAt,
  href: memoHref(memo, viewerId),
});

const encountersOf = (row: PersonMetInSource, viewerId: string) => {
  const meetings = Array.filterMap(row.callParticipants, ({ call }) =>
    Option.map(Option.fromNullable(call), (found) => meetingEncounter(found, viewerId)),
  );
  const memos = Array.filterMap(row.memoSpeakers, ({ memo }) =>
    Option.map(Option.fromNullable(memo), (found) => memoEncounter(found, viewerId)),
  );

  return Array.dedupeWith([...meetings, ...memos], (first, second) => first.key === second.key);
};

export const personEncounters = ({ row, viewerId }: EncounterOptions) =>
  pipe(
    Option.fromNullable(row),
    Option.map((found) => sortEncounters(encountersOf(found, viewerId))),
    Option.getOrElse((): ReadonlyArray<PersonEncounter> => []),
  );
