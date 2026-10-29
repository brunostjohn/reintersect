import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { generateShareToken } from "@reintersect/effect/calls";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { Composio } from "@reintersect/effect/services";
import { PASSPORT_SHARE_NAMES } from "@reintersect/effect/test";
import { PublicPassportPayloadSchema } from "@reintersect/effect/types";
import { Array, Effect, Equal, Exit, Layer, Option, Schema } from "effect";
import { writeCachedPassport } from "#passport/cache";
import {
  cachePassportVerdict,
  createPublicLinksTestLayer,
  PASSPORT_BEARER,
  sharedPassport,
} from "#publicLinks/testFixtures";
import { buildPublicLinkSnapshot } from "./index";

const ENTITY_NAMES = [
  PASSPORT_SHARE_NAMES.entity,
  PASSPORT_SHARE_NAMES.secondEntity,
  PASSPORT_SHARE_NAMES.outsider,
  PASSPORT_SHARE_NAMES.territory,
  PASSPORT_SHARE_NAMES.secondTerritory,
  PASSPORT_SHARE_NAMES.relation,
];

const ABSOLUTE_URL = /^https:\/\//u;

const TestLayer = Layer.mergeAll(
  createPublicLinksTestLayer(),
  KeyValueStore.layerMemory,
  Layer.succeed(Composio, {} as unknown as Composio),
);

const snapshotFor = (includePeople: boolean) =>
  Effect.flatMap(generateShareToken, (token) =>
    buildPublicLinkSnapshot({
      link: {
        kind: "passport",
        organizationId: REINTERSECT_ORG_ID,
        postId: null,
        agentConversationId: null,
        passportMemberId: PASSPORT_BEARER.memberId,
        messageId: null,
        storyId: null,
        includeReplies: false,
        includePeople,
        shape: "whole",
      },
      token,
    }),
  );

const NO_PASSPORT = Exit.fail(new PublicLinkNotShareableError({ reason: "no_passport" }));

const DEPARTED_MEMBER_ID = "member_departed_q8";

const passportWithDepartedOutsider = {
  ...sharedPassport,
  nodes: Array.map(sharedPassport.nodes, (node, index) =>
    index === 3 ? { ...node, memberId: DEPARTED_MEMBER_ID } : node,
  ),
};

describe("passport public link snapshot", () => {
  it.scoped(
    "freezes the bearer's scrubbed passport with absolute avatars and its node count",
    Effect.fn(function* () {
      yield* cachePassportVerdict(true);

      const { json, media, sourceCount } = yield* snapshotFor(false);
      const payload = yield* Schema.decodeUnknown(Schema.parseJson(PublicPassportPayloadSchema))(
        json,
      );

      expect(media).toEqual([]);
      expect(sourceCount).toStrictEqual(Option.some(sharedPassport.nodes.length));
      expect(payload.showPeople).toBe(false);
      expect(payload.passport.bearer).toMatchObject({
        memberId: PASSPORT_BEARER.memberId,
        name: PASSPORT_SHARE_NAMES.bearer,
        workspace: { name: PASSPORT_SHARE_NAMES.workspace },
      });
      expect(payload.passport.bearer.avatar?.image).toMatch(ABSOLUTE_URL);
      expect(payload.passport.bearer.workspace.logo?.image).toMatch(ABSOLUTE_URL);
      expect(payload.passport.nodes[2]).toMatchObject({ name: "", avatar: null });
      for (const name of [...ENTITY_NAMES, PASSPORT_SHARE_NAMES.member, BRUNO_MEMBER_ID]) {
        expect(json).not.toContain(name);
      }
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "keeps people when the link shows them, still without entity or circle names",
    Effect.fn(function* () {
      yield* cachePassportVerdict(true);

      const { json } = yield* snapshotFor(true);
      const payload = yield* Schema.decodeUnknown(Schema.parseJson(PublicPassportPayloadSchema))(
        json,
      );
      const [person] = payload.passport.chapters.people ?? [];

      expect(payload.showPeople).toBe(true);
      expect(person).toMatchObject({
        memberId: BRUNO_MEMBER_ID,
        name: PASSPORT_SHARE_NAMES.member,
      });
      expect(person?.avatar?.image).toMatch(ABSOLUTE_URL);
      for (const name of ENTITY_NAMES) expect(json).not.toContain(name);
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "anonymises shown people without an active member profile, node and chapter alike",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      yield* writeCachedPassport({
        subject: PASSPORT_BEARER,
        passport: Option.some(passportWithDepartedOutsider),
      });
      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

      const { json } = yield* snapshotFor(true);
      const { passport } = yield* Schema.decodeUnknown(
        Schema.parseJson(PublicPassportPayloadSchema),
      )(json);
      const [person] = passport.chapters.people ?? [];
      const [, , memberNode, outsiderNode] = passport.nodes;

      expect(memberNode).toMatchObject({ name: "", avatar: null });
      expect(memberNode?.memberId).toMatch(/^f[0-9a-z]+$/u);
      expect(person).toMatchObject({ name: "", avatar: null, memberId: memberNode?.memberId });
      expect(outsiderNode).toMatchObject({ name: "", avatar: null });
      expect(outsiderNode?.memberId).toMatch(/^f[0-9a-z]+$/u);
      expect(outsiderNode?.memberId).not.toBe(memberNode?.memberId);
      expect(passport.nodes[0]).toMatchObject({
        name: PASSPORT_SHARE_NAMES.bearer,
        memberId: PASSPORT_BEARER.memberId,
      });
      for (const name of [
        PASSPORT_SHARE_NAMES.member,
        PASSPORT_SHARE_NAMES.outsider,
        BRUNO_MEMBER_ID,
        DEPARTED_MEMBER_ID,
      ]) {
        expect(json).not.toContain(name);
      }
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "refuses a bearer without a passport or who was deactivated",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const ineligible = yield* snapshotFor(false).pipe(Effect.exit);

      yield* cachePassportVerdict(true);
      yield* db.member.update({
        where: { id: PASSPORT_BEARER.memberId },
        data: { deactivated: true },
      });

      const deactivated = yield* snapshotFor(false).pipe(Effect.exit);

      expect(Equal.equals(ineligible, NO_PASSPORT)).toBe(true);
      expect(Equal.equals(deactivated, NO_PASSPORT)).toBe(true);
    }, Effect.provide(TestLayer)),
  );
});
