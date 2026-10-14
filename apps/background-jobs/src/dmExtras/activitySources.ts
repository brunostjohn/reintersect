import type { JSONContent } from "@tiptap/core";
import type {
  FollowUpActivity,
  FollowUpActivityStatus,
  MoveRequestActivity,
  PromiseActivity,
} from "#notifications/types";
import { PrismaService } from "@reintersect/database";
import {
  chatMessagePath,
  dmCallRecapPath,
  getCallRecapPermalink,
  getMessagePermalink,
  getPersonPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Layer, Match, Option, pipe } from "effect";
import {
  FollowUpActivitySource,
  MoveRequestActivitySource,
  PromiseActivitySource,
} from "#notifications/activitySources";

const FOLLOW_UP_TEXT_MAX = 280;

const absolute = (path: string) => new URL(path, appUrl).toString();

const otherOf = (memberId: string, left: string | null, right: string | null) =>
  Option.fromNullable(left === memberId ? right : left);

interface PromiseLinkSource {
  readonly ownerMemberId: string;
  readonly dmMessageId: string | null;
  readonly pairMemberAId: string | null;
  readonly pairMemberBId: string | null;
  readonly chatMessageId: string | null;
  readonly callId: string | null;
  readonly team: { readonly slug: string } | null;
  readonly call: { readonly postId: string | null } | null;
}

const promiseLink = (promise: PromiseLinkSource) => {
  const partner = otherOf(promise.ownerMemberId, promise.pairMemberAId, promise.pairMemberBId);

  return pipe(
    Option.all({ messageId: Option.fromNullable(promise.dmMessageId), personId: partner }),
    Option.map(({ messageId, personId }) =>
      getMessagePermalink({ origin: appUrl, personId, messageId }),
    ),
    Option.orElse(() =>
      Option.map(
        Option.all({
          messageId: Option.fromNullable(promise.chatMessageId),
          teamSlug: Option.map(Option.fromNullable(promise.team), ({ slug }) => slug),
        }),
        (path) => absolute(chatMessagePath(path)),
      ),
    ),
    Option.orElse(() =>
      Option.map(
        Option.all({
          callId: Option.fromNullable(promise.callId),
          teamSlug: Option.map(Option.fromNullable(promise.team), ({ slug }) => slug),
          postId: Option.flatMap(Option.fromNullable(promise.call), ({ postId }) =>
            Option.fromNullable(postId),
          ),
        }),
        (path) => getCallRecapPermalink({ origin: appUrl, ...path }),
      ),
    ),
    Option.orElse(() =>
      Option.map(
        Option.all({ callId: Option.fromNullable(promise.callId), personId: partner }),
        (path) => absolute(dmCallRecapPath(path)),
      ),
    ),
    Option.getOrElse(() => appUrl),
  );
};

const loadPromise = Effect.fn("dmExtras.activity.loadPromise")(function* (promiseId: string) {
  const db = yield* PrismaService;

  const promise = yield* db.memberPromise.findUnique({
    where: { id: promiseId },
    select: {
      ownerMemberId: true,
      text: true,
      dueAt: true,
      status: true,
      dmMessageId: true,
      pairMemberAId: true,
      pairMemberBId: true,
      chatMessageId: true,
      callId: true,
      owner: { select: { timeZone: true } },
      team: { select: { slug: true } },
      call: { select: { postId: true } },
    },
  });

  return Option.flatMap(Option.fromNullable(promise), (row) =>
    Option.map(
      Option.fromNullable(row.dueAt),
      (dueAt): PromiseActivity => ({
        ownerMemberId: row.ownerMemberId,
        text: row.text,
        dueAt,
        timeZone: row.owner.timeZone,
        status: row.status,
        redirectUrl: promiseLink(row),
      }),
    ),
  );
});

const loadMoveRequest = Effect.fn("dmExtras.activity.loadMoveRequest")(function* (
  moveRequestId: string,
) {
  const db = yield* PrismaService;

  const request = yield* db.dmMoveRequest.findUnique({
    where: { id: moveRequestId },
    select: {
      requesterMemberId: true,
      partnerMemberId: true,
      status: true,
      team: { select: { name: true } },
      requester: { select: { user: { select: { firstName: true, name: true } } } },
    },
  });

  return Option.map(
    Option.fromNullable(request),
    (row): MoveRequestActivity => ({
      approverMemberId: row.partnerMemberId,
      requesterMemberId: row.requesterMemberId,
      requesterFirstName: row.requester.user.firstName ?? row.requester.user.name ?? "",
      circleName: row.team.name,
      status: row.status,
      redirectUrl: getPersonPermalink({ origin: appUrl, personId: row.requesterMemberId }),
    }),
  );
});

const followUpStatus = (status: string): FollowUpActivityStatus =>
  Match.value(status).pipe(
    Match.when("cancelled", (): FollowUpActivityStatus => "cancelled"),
    Match.when("answered", (): FollowUpActivityStatus => "done"),
    Match.orElse((): FollowUpActivityStatus => "pending"),
  );

const excerpt = (content: unknown) =>
  Array.join(
    Array.take(
      Array.fromIterable(plainTextFromContent(content as JSONContent).trim()),
      FOLLOW_UP_TEXT_MAX,
    ),
    "",
  );

const loadFollowUp = Effect.fn("dmExtras.activity.loadFollowUp")(function* (followUpId: string) {
  const db = yield* PrismaService;

  const followUp = yield* db.followUp.findUnique({
    where: { id: followUpId },
    select: {
      memberId: true,
      kind: true,
      status: true,
      partnerMemberId: true,
      dmMessage: { select: { id: true, content: true } },
      chatMessage: {
        select: {
          id: true,
          content: true,
          teamId: true,
          postId: true,
          team: { select: { slug: true } },
        },
      },
    },
  });
  const partnerNames = yield* Effect.transposeMapOption(
    Option.flatMap(Option.fromNullable(followUp), ({ partnerMemberId }) =>
      Option.fromNullable(partnerMemberId),
    ),
    (partnerMemberId) =>
      db.member.findUnique({
        where: { id: partnerMemberId },
        select: { user: { select: { firstName: true } } },
      }),
  );
  const partnerFirstName = pipe(
    Option.flatMap(partnerNames, Option.fromNullable),
    Option.flatMap(({ user }) => Option.fromNullable(user.firstName)),
    Option.getOrNull,
  );

  return Option.flatMap(Option.fromNullable(followUp), (row) => {
    const dm = Option.map(
      Option.all({
        message: Option.fromNullable(row.dmMessage),
        partnerMemberId: Option.fromNullable(row.partnerMemberId),
      }),
      ({ message, partnerMemberId }): FollowUpActivity => ({
        ownerMemberId: row.memberId,
        kind: row.kind,
        subject: { kind: "dm", partnerMemberId, partnerFirstName, messageId: message.id },
        status: followUpStatus(row.status),
        text: excerpt(message.content),
        redirectUrl: getMessagePermalink({
          origin: appUrl,
          personId: partnerMemberId,
          messageId: message.id,
        }),
      }),
    );

    return Option.orElse(dm, () =>
      Option.flatMap(Option.fromNullable(row.chatMessage), (message) =>
        Option.map(
          Option.all({
            teamId: Option.fromNullable(message.teamId),
            teamSlug: Option.map(Option.fromNullable(message.team), ({ slug }) => slug),
          }),
          ({ teamId, teamSlug }): FollowUpActivity => ({
            ownerMemberId: row.memberId,
            kind: row.kind,
            subject: {
              kind: "chat",
              circleId: teamId,
              postId: message.postId,
              messageId: message.id,
            },
            status: followUpStatus(row.status),
            text: excerpt(message.content),
            redirectUrl: absolute(chatMessagePath({ teamSlug, messageId: message.id })),
          }),
        ),
      ),
    );
  });
});

export const DmExtrasActivitySourcesLive = Layer.mergeAll(
  Layer.effect(
    PromiseActivitySource,
    Effect.map(PrismaService, (db) =>
      PromiseActivitySource.of({
        load: (promiseId) =>
          loadPromise(promiseId).pipe(Effect.provideService(PrismaService, db), Effect.orDie),
      }),
    ),
  ),
  Layer.effect(
    MoveRequestActivitySource,
    Effect.map(PrismaService, (db) =>
      MoveRequestActivitySource.of({
        load: (moveRequestId) =>
          loadMoveRequest(moveRequestId).pipe(
            Effect.provideService(PrismaService, db),
            Effect.orDie,
          ),
      }),
    ),
  ),
  Layer.effect(
    FollowUpActivitySource,
    Effect.map(PrismaService, (db) =>
      FollowUpActivitySource.of({
        load: (followUpId) =>
          loadFollowUp(followUpId).pipe(Effect.provideService(PrismaService, db), Effect.orDie),
      }),
    ),
  ),
);
