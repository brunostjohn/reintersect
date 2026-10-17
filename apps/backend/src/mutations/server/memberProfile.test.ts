import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { memberProfileServerMutators } from "#mutations/server/memberProfile";

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const FORGED = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const capturedEvents = Effect.fn("memberProfileTest.capturedEvents")(function* () {
  const posthog = yield* PosthogTest;

  return yield* posthog.getCapturedEvents;
});

const capturedFields = Effect.fn("memberProfileTest.capturedFields")(function* () {
  const captures = yield* capturedEvents();

  return captures
    .filter(({ event }) => event === "member_profile_updated")
    .map(({ properties }) => properties?.fields);
});

describe("[zero.server] memberProfile.update", () => {
  it.effect(
    "captures only the fields that changed, never their content",
    Effect.fn(
      function* () {
        yield* runMutator(memberProfileServerMutators.update, {
          args: { bio: "Building Reintersect", links: ["github.com/brunostjohn"] },
          ctx: BRUNO,
        });
        yield* runMutator(memberProfileServerMutators.update, {
          args: { bio: "Building Reintersect", links: ["github.com/brunostjohn", "x.com/bruno"] },
          ctx: BRUNO,
        });
        yield* runMutator(memberProfileServerMutators.update, {
          args: { bio: "Building Reintersect" },
          ctx: BRUNO,
        });

        expect(yield* capturedFields()).toEqual([["bio", "links"], ["links"]]);
        expect(JSON.stringify(yield* capturedEvents())).not.toContain("Building Reintersect");
        expect(JSON.stringify(yield* capturedEvents())).not.toContain("brunostjohn");
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects an edit to another member's profile without capturing",
    Effect.fn(
      function* () {
        const result = yield* runMutator(memberProfileServerMutators.update, {
          args: { bio: "Not mine" },
          ctx: FORGED,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* capturedFields()).toEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] memberProfile.updateContact", () => {
  it.effect(
    "captures phone, email and share changes as field names only",
    Effect.fn(
      function* () {
        yield* runMutator(memberProfileServerMutators.updateContact, {
          args: { phone: "+353 87 123 4567" },
          ctx: BRUNO,
        });
        yield* runMutator(memberProfileServerMutators.updateContact, {
          args: { email: "hi@bruno.dev", shareEmail: true },
          ctx: BRUNO,
        });
        yield* runMutator(memberProfileServerMutators.updateContact, {
          args: { phone: "+353 87 123 4567" },
          ctx: BRUNO,
        });

        expect(yield* capturedFields()).toEqual([["phone"], ["email", "share_email"]]);
        expect(JSON.stringify(yield* capturedEvents())).not.toContain("4567");
        expect(JSON.stringify(yield* capturedEvents())).not.toContain("bruno.dev");
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] memberProfile.clearBanner", () => {
  it.effect(
    "captures a cleared banner only when there was one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(memberProfileServerMutators.clearBanner, { args: {}, ctx: BRUNO });
        yield* db.memberProfile.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            bannerImage: `${BRUNO_MEMBER_ID}/profile-banner/one`,
            bannerAccent: "#773aed",
          },
        });
        yield* runMutator(memberProfileServerMutators.clearBanner, { args: {}, ctx: BRUNO });

        expect(yield* capturedFields()).toEqual([["banner"]]);
        expect(
          yield* db.memberProfile.findUniqueOrThrow({
            where: { memberId: BRUNO_MEMBER_ID },
            select: { bannerImage: true, bannerAccent: true },
          }),
        ).toEqual({ bannerImage: null, bannerAccent: null });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
