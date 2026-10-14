import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
import { memberProfileQueries } from "#queries/memberProfile";
import { personQueries } from "#queries/people";

const FABIA_PROFILE = {
  memberId: FABIA_MEMBER_ID,
  bio: "Designing Reintersect.",
  bannerImage: `${FABIA_MEMBER_ID}/profile-banner/one`,
  bannerAccent: "#773aed",
  links: ["https://github.com/fabia"],
  phone: "+353 87 123 4567",
  email: "fabia@example.com",
  shareEmail: true,
};

const queryProfile = (ctx: typeof BRUNO_CTX, memberId: string) =>
  runZQL(memberProfileQueries.byMember.fn({ args: { memberId }, ctx }));

const seedProfiles = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberProfile.createMany({
    data: [
      FABIA_PROFILE,
      { memberId: AUSTIN_MEMBER_ID, bio: "Shipping things.", phone: "+1 415 555 0134" },
      { memberId: BRUNO_MEMBER_ID, email: "bruno@example.com", shareEmail: true },
    ],
  });
});

const sandboxCtxForBruno = Effect.gen(function* () {
  const db = yield* PrismaService;

  const sandboxMember = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return { memberId: sandboxMember.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };
});

describe("memberProfile.byMember", () => {
  it.effect("returns a teammate's whole profile to a member of the same workspace", () =>
    Effect.gen(function* () {
      yield* seedProfiles;

      expect(yield* queryProfile(BRUNO_CTX, FABIA_MEMBER_ID)).toMatchObject(FABIA_PROFILE);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns your own profile", () =>
    Effect.gen(function* () {
      yield* seedProfiles;

      expect(yield* queryProfile(BRUNO_CTX, BRUNO_MEMBER_ID)).toMatchObject({
        memberId: BRUNO_MEMBER_ID,
        shareEmail: true,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns only the requested member's row", () =>
    Effect.gen(function* () {
      yield* seedProfiles;

      const profile = yield* queryProfile(FABIA_CTX, AUSTIN_MEMBER_ID);

      expect(profile?.memberId).toBe(AUSTIN_MEMBER_ID);
      expect(profile?.bio).toBe("Shipping things.");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "never sends a member of another workspace any of the banner, bio, links or contact",
    () =>
      Effect.gen(function* () {
        yield* seedProfiles;

        const sandboxCtx = yield* sandboxCtxForBruno;
        const leaked = yield* queryProfile(sandboxCtx, FABIA_MEMBER_ID);

        expect(leaked).toBeUndefined();
        expect(JSON.stringify(leaked ?? null)).not.toContain(FABIA_PROFILE.bannerImage);
        expect(yield* queryProfile(sandboxCtx, BRUNO_MEMBER_ID)).toBeUndefined();
        expect(yield* queryProfile(sandboxCtx, AUSTIN_MEMBER_ID)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns nothing when the session claims a workspace the member is not in", () =>
    Effect.gen(function* () {
      yield* seedProfiles;

      const forged = { memberId: BRUNO_MEMBER_ID, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };

      expect(yield* queryProfile(forged, FABIA_MEMBER_ID)).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides a deactivated member's profile and stops a deactivated viewer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedProfiles;
      yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

      expect(yield* queryProfile(BRUNO_CTX, FABIA_MEMBER_ID)).toBeUndefined();
      expect(yield* queryProfile(FABIA_CTX, AUSTIN_MEMBER_ID)).toBeUndefined();
      expect(yield* queryProfile(BRUNO_CTX, AUSTIN_MEMBER_ID)).toMatchObject({
        memberId: AUSTIN_MEMBER_ID,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps every profile field off the member row that other queries sync", () =>
    Effect.gen(function* () {
      yield* seedProfiles;

      const person = yield* runZQL(
        personQueries.person.fn({ args: { memberId: FABIA_MEMBER_ID }, ctx: BRUNO_CTX }),
      );
      const synced = JSON.stringify(person);

      expect(person?.id).toBe(FABIA_MEMBER_ID);
      expect(person).not.toHaveProperty("bio");
      expect(person).not.toHaveProperty("bannerImage");
      expect(synced).not.toContain(FABIA_PROFILE.bannerImage);
      expect(synced).not.toContain(FABIA_PROFILE.bio);
      expect(synced).not.toContain(FABIA_PROFILE.phone);
      expect(synced).not.toContain("github.com/fabia");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("is empty when the member has no profile yet", () =>
    Effect.gen(function* () {
      expect(yield* queryProfile(BRUNO_CTX, FABIA_MEMBER_ID)).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
