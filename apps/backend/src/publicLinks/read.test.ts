import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { generateShareToken } from "@reintersect/effect/calls";
import { scrubPassport } from "@reintersect/effect/publicLinks";
import { PASSPORT_SHARE_NAMES, PosthogTest } from "@reintersect/effect/test";
import { Effect } from "effect";
import {
  createPublicLinksTestLayer,
  readPublicLinkJson,
  seedPassportLink,
  seedPostLink,
  sendPublicLinkRequest,
  sharedPassport,
} from "./testFixtures";

describe("public link read endpoint", () => {
  it.scoped(
    "serves the frozen snapshot with the live workspace, circle and sharer",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, teamId, postId } = yield* seedPostLink();

      yield* db.team.update({ where: { id: teamId }, data: { name: "Launch crew", emoji: "🚀" } });

      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
        select: { name: true },
      });
      const { status, body } = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(status).toBe(200);
      expect(body).toMatchObject({
        kind: "post",
        link: { title: "Launch plan", includeReplies: true },
        workspace: { name: organization.name, seed: REINTERSECT_ORG_ID },
        circle: { name: "Launch crew", emoji: "🚀" },
        sharer: { id: FABIA_MEMBER_ID, kind: "member", workspaceName: organization.name },
        payload: { conversation: { id: postId, replyCount: 2 } },
      });
      expect(body.payload.replies.items).toHaveLength(2);
      expect(JSON.stringify(body)).not.toContain(token);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "serves a post snapshot stored before integration blocks existed",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, linkId } = yield* seedPostLink();
      const { payload } = yield* db.publicLinkSnapshot.findUniqueOrThrow({
        where: { publicLinkId: linkId },
        select: { payload: true },
      });
      const stored = JSON.parse(
        JSON.stringify(payload, (key, value) => (key === "integrationBlocks" ? undefined : value)),
      );

      yield* db.publicLinkSnapshot.update({
        where: { publicLinkId: linkId },
        data: { payload: stored },
      });

      const { status, body } = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(JSON.stringify(stored)).not.toContain("integrationBlocks");
      expect(status).toBe(200);
      expect(body.payload.conversation.resources.integrationBlocks).toStrictEqual({});
      expect(body.payload.replies.resources.integrationBlocks).toStrictEqual({});
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "serves a passport snapshot with no circle and no entity or people names",
    Effect.fn(function* () {
      const { token } = yield* seedPassportLink();

      const { status, body } = yield* readPublicLinkJson(`/public-links/${token}`);
      const json = JSON.stringify(body);

      expect(status).toBe(200);
      expect(body).toMatchObject({
        kind: "passport",
        circle: null,
        sharer: { id: FABIA_MEMBER_ID, kind: "member" },
        payload: { showPeople: false, passport: { bearer: { memberId: FABIA_MEMBER_ID } } },
      });
      expect(body.payload.passport.nodes).toHaveLength(5);
      for (const name of [
        PASSPORT_SHARE_NAMES.entity,
        PASSPORT_SHARE_NAMES.territory,
        PASSPORT_SHARE_NAMES.member,
        BRUNO_MEMBER_ID,
      ]) {
        expect(json).not.toContain(name);
      }
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "blanks a shown person whose member was deactivated after the share, node and chapter alike",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token } = yield* seedPassportLink(true);
      const before = yield* readPublicLinkJson(`/public-links/${token}`);

      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

      const { body } = yield* readPublicLinkJson(`/public-links/${token}`);
      const [person] = body.payload.passport.chapters.people;
      const [, , memberNode] = body.payload.passport.nodes;
      const hidden = scrubPassport(sharedPassport, { showPeople: false, salt: token });

      expect(before.body.payload.passport.nodes[2]).toMatchObject({
        name: PASSPORT_SHARE_NAMES.member,
        memberId: BRUNO_MEMBER_ID,
      });
      expect(memberNode).toMatchObject({
        name: "",
        avatar: null,
        memberId: hidden.nodes[2]?.memberId,
      });
      expect(person).toMatchObject({
        name: "",
        avatar: null,
        memberId: memberNode.memberId,
        sharedConversations: 3,
      });
      expect(JSON.stringify(body.payload)).not.toContain(BRUNO_MEMBER_ID);
      expect(JSON.stringify(body.payload)).not.toContain(PASSPORT_SHARE_NAMES.member);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "answers 404 for an unknown or malformed token",
    Effect.fn(function* () {
      const unknown = yield* generateShareToken;

      const missing = yield* readPublicLinkJson(`/public-links/${unknown}`);
      const malformed = yield* readPublicLinkJson("/public-links/not-a-token");

      expect(missing.status).toBe(404);
      expect(missing.body).toMatchObject({ _tag: "PublicLinkUnavailableError" });
      expect(malformed.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "answers 404 once the workspace switches public links off",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token } = yield* seedPostLink();

      yield* db.organization.update({
        where: { id: REINTERSECT_ORG_ID },
        data: { publicLinksEnabled: false },
      });

      const { status } = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "answers 404 once the sharer leaves the circle",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, teamId } = yield* seedPostLink();

      yield* db.teamMember.deleteMany({ where: { teamId, memberId: FABIA_MEMBER_ID } });

      const { status } = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "drops a deleted reply, its count, its participant and quotes of it",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, doomedReplyId, keptReplyId } = yield* seedPostLink();

      yield* db.teamMessageBoardPostComment.delete({ where: { id: doomedReplyId } });

      const { status, body } = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(status).toBe(200);
      expect(body.payload.replies.items.map(({ id }: { id: string }) => id)).toEqual([keptReplyId]);
      expect(body.payload.conversation.replyCount).toBe(1);
      expect(body.payload.conversation.participants.map(({ id }: { id: string }) => id)).toEqual([
        BRUNO_MEMBER_ID,
      ]);
      expect(body.payload.replies.resources.quotes[`reply:${doomedReplyId}`]).toEqual({
        visible: false,
      });
      expect(body.payload.replies.resources.quotes[`reply:${keptReplyId}`]).toMatchObject({
        visible: true,
      });
      expect(JSON.stringify(body)).not.toContain("Thursday works");
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "answers 503 while the snapshot is missing or belongs to another token",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const stale = yield* seedPostLink();
      const pending = yield* seedPostLink();
      const rotated = yield* generateShareToken;

      yield* db.publicLinkSnapshot.update({
        where: { publicLinkId: stale.linkId },
        data: { token: rotated },
      });
      yield* db.publicLinkSnapshot.delete({ where: { publicLinkId: pending.linkId } });

      const mismatch = yield* sendPublicLinkRequest(`/public-links/${stale.token}`);
      const missing = yield* sendPublicLinkRequest(`/public-links/${pending.token}`);

      expect(mismatch.status).toBe(503);
      expect(missing.status).toBe(503);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "records an open as the sharer and refuses one for a dead link",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { token, linkId } = yield* seedPostLink();
      const opened = yield* sendPublicLinkRequest(`/public-links/${token}/open`, {
        method: "POST",
      });

      yield* db.organization.update({
        where: { id: REINTERSECT_ORG_ID },
        data: { publicLinksEnabled: false },
      });

      const refused = yield* sendPublicLinkRequest(`/public-links/${token}/open`, {
        method: "POST",
      });
      const captured = yield* posthog.getCapturedEvents;
      const opens = captured.filter(({ event }) => event === "public_link_opened");

      expect(opened.status).toBe(204);
      expect(refused.status).toBe(404);
      expect(opens).toHaveLength(1);
      expect(opens[0]).toMatchObject({
        distinctId: FABIA_USER_ID,
        properties: { link_kind: "post", target_link_id: linkId },
      });
      expect(JSON.stringify(opens)).not.toContain(token);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
