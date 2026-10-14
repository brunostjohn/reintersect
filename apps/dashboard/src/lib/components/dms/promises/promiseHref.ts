import type { MemberPromiseSource } from "@reintersect/database/zero";
import {
  callCardPath,
  chatMessagePath,
  formatMessagePermalinkHash,
  personPath,
} from "@reintersect/effect/schema";
import { Match, Option } from "effect";
import { dmCallRecapHref } from "$lib/components/calls/callPaths";

export interface PromiseLinkSource {
  readonly source: MemberPromiseSource;
  readonly dmMessageId: string | null;
  readonly chatMessageId: string | null;
  readonly callId: string | null;
  readonly teamId: string | null;
  readonly postId: string | null;
}

export interface PromiseLinkPlace {
  readonly partnerId: string | null;
  readonly teamSlug: string | null;
}

export const promiseHref = (row: PromiseLinkSource, place: PromiseLinkPlace) => {
  const partnerId = Option.fromNullable(place.partnerId);
  const teamSlug = Option.fromNullable(place.teamSlug);

  return Match.value(row.source).pipe(
    Match.when("dm", () =>
      Option.map(
        Option.all({ personId: partnerId, messageId: Option.fromNullable(row.dmMessageId) }),
        ({ personId, messageId }) =>
          `${personPath({ personId })}${formatMessagePermalinkHash(messageId)}`,
      ),
    ),
    Match.when("circleChat", () =>
      Option.map(
        Option.all({ messageId: Option.fromNullable(row.chatMessageId), teamSlug }),
        chatMessagePath,
      ),
    ),
    Match.when("call", () =>
      Option.flatMap(Option.fromNullable(row.callId), (callId) =>
        row.teamId === null
          ? Option.map(partnerId, (partnerMemberId) => dmCallRecapHref({ partnerMemberId, callId }))
          : Option.map(
              Option.all({ postId: Option.fromNullable(row.postId), teamSlug }),
              (conversation) => callCardPath({ ...conversation, callId }),
            ),
      ),
    ),
    Match.exhaustive,
    Option.getOrNull,
  );
};
