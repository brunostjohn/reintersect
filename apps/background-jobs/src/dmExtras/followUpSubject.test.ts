import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  circleChatClientMutators,
  type FollowUpSubjectSource,
  followUpSubject,
  postClientMutators,
} from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { followUpDueSignals } from "#activity/signals/dmExtras";

const brunoSends = Effect.fn("test.brunoSends")(function* (postId: string | undefined) {
  const id = createId();
  const at = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(at),
      createdAt: at,
      content: textDocument("Remind me about the launch copy"),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const conversation = Effect.fn("test.conversation")(function* () {
  const postId = createId();
  const at = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt: at,
      eventId: createUlid(at),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const signalSubjectKey = Effect.fn("test.signalSubjectKey")(function* (
  source: FollowUpSubjectSource,
) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.followUp.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      memberId: BRUNO_MEMBER_ID,
      kind: "remindMe",
      partnerMemberId: source.partnerMemberId,
      chatMessageId: source.chatMessageId,
      dueAt: new Date(),
    },
  });

  const signals = yield* followUpDueSignals({
    payload: { followUpId: id },
    context: {},
    memberIds: [BRUNO_MEMBER_ID],
  });

  return Option.map(Array.head(signals), ({ subject }) =>
    activitySubjectKey(subject.kind, subject.id),
  );
});

const mutatorSubjectKey = (source: FollowUpSubjectSource) =>
  Option.map(followUpSubject(source), ({ kind, id }) => activitySubjectKey(kind, id));

describe("followUpSubject", () => {
  it.effect(
    "names the same Activity subject as the follow-up-due signal",
    () =>
      Effect.gen(function* () {
        const postId = yield* conversation();
        const filed = yield* brunoSends(postId);
        const unfiled = yield* brunoSends(undefined);
        const sources: ReadonlyArray<FollowUpSubjectSource> = [
          { partnerMemberId: FABIA_MEMBER_ID, chatMessageId: null, postId: null },
          { partnerMemberId: null, chatMessageId: filed, postId },
          { partnerMemberId: null, chatMessageId: unfiled, postId: null },
        ];

        const fromSignals = yield* Effect.forEach(sources, signalSubjectKey);

        expect(fromSignals).toStrictEqual(Array.map(sources, mutatorSubjectKey));
        expect(fromSignals).toStrictEqual([
          Option.some(`dm:${FABIA_MEMBER_ID}`),
          Option.some(`conversation:${postId}`),
          Option.some(`chatMessage:${unfiled}`),
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it("has no subject when the follow-up points at nothing", () => {
    expect(
      followUpSubject({ partnerMemberId: null, chatMessageId: null, postId: null }),
    ).toStrictEqual(Option.none());
  });
});
