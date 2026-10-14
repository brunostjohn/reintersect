import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { MEMBER_BIO_MAX } from "@reintersect/effect/schema";
import { Effect, Equal, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import { memberProfileClientMutators } from "#mutations/index";

const FORGED_CTX = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const profileOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) => db.memberProfile.findUnique({ where: { memberId } }));

const signInEmailOf = (userId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } }),
  ).pipe(Effect.map(({ email }) => email));

interface Rejection {
  readonly argumentName: string;
  readonly message: string;
}

const failsWith = (exit: Exit.Exit<unknown, unknown>, rejection: Rejection) =>
  Equal.equals(exit, Exit.fail(new InvalidArgumentException(rejection)));

describe("[zero.client] memberProfile.update", () => {
  it.effect(
    "stores a tidied bio and normalised, de-duplicated links",
    Effect.fn(
      function* () {
        yield* runMutator(memberProfileClientMutators.update, {
          args: {
            bio: "  Building Reintersect.\n\n\n\nSay hi.  ",
            links: [
              "github.com/brunostjohn",
              "https://github.com/brunostjohn",
              "x.com/reintersect",
            ],
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* profileOf(BRUNO_MEMBER_ID)).toMatchObject({
          bio: "Building Reintersect.\n\nSay hi.",
          links: ["https://github.com/brunostjohn", "https://x.com/reintersect"],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "only touches the fields it is given and clears a blank bio",
    Effect.fn(
      function* () {
        yield* runMutator(memberProfileClientMutators.update, {
          args: { bio: "Hello", links: ["https://reintersect.com"] },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(memberProfileClientMutators.update, {
          args: { bio: "   " },
          ctx: BRUNO_CTX,
        });

        expect(yield* profileOf(BRUNO_MEMBER_ID)).toMatchObject({
          bio: null,
          links: ["https://reintersect.com/"],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a bio over the limit and a link that is not a web address",
    Effect.fn(
      function* () {
        const longBio = yield* runMutator(memberProfileClientMutators.update, {
          args: { bio: "a".repeat(MEMBER_BIO_MAX + 1) },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const badLink = yield* runMutator(memberProfileClientMutators.update, {
          args: { links: ["javascript:alert(1)"] },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          failsWith(longBio, {
            argumentName: "bio",
            message: `A bio can be at most ${MEMBER_BIO_MAX} characters.`,
          }),
        ).toBe(true);
        expect(
          failsWith(badLink, {
            argumentName: "links",
            message: "A link must be an http or https address.",
          }),
        ).toBe(true);
        expect(yield* profileOf(BRUNO_MEMBER_ID)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never edits another member's profile",
    Effect.fn(
      function* () {
        const result = yield* runMutator(memberProfileClientMutators.update, {
          args: { bio: "Not mine" },
          ctx: FORGED_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* profileOf(FABIA_MEMBER_ID)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] memberProfile.updateContact", () => {
  it.effect(
    "creates the contact row and fills the sign-in email when sharing turns on",
    Effect.fn(
      function* () {
        yield* runMutator(memberProfileClientMutators.updateContact, {
          args: { phone: " +353 87 123 4567 ", shareEmail: true },
          ctx: BRUNO_CTX,
        });

        expect(yield* profileOf(BRUNO_MEMBER_ID)).toMatchObject({
          phone: "+353 87 123 4567",
          email: yield* signInEmailOf(BRUNO_USER_ID),
          shareEmail: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps an edited email while shared, keeps the bio, and clears a blank phone",
    Effect.fn(
      function* () {
        yield* runMutator(memberProfileClientMutators.update, {
          args: { bio: "Building Reintersect" },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(memberProfileClientMutators.updateContact, {
          args: { phone: "(415) 555-0134", email: "hi@bruno.dev", shareEmail: true },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(memberProfileClientMutators.updateContact, {
          args: { phone: "" },
          ctx: BRUNO_CTX,
        });

        expect(yield* profileOf(BRUNO_MEMBER_ID)).toMatchObject({
          bio: "Building Reintersect",
          phone: null,
          email: "hi@bruno.dev",
          shareEmail: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "forgets the email when sharing turns off, so it never syncs, and restores the sign-in email",
    Effect.fn(
      function* () {
        yield* runMutator(memberProfileClientMutators.updateContact, {
          args: { email: "hi@bruno.dev", shareEmail: true },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(memberProfileClientMutators.updateContact, {
          args: { shareEmail: false },
          ctx: BRUNO_CTX,
        });

        expect(yield* profileOf(BRUNO_MEMBER_ID)).toMatchObject({
          email: null,
          shareEmail: false,
        });

        yield* runMutator(memberProfileClientMutators.updateContact, {
          args: { shareEmail: true },
          ctx: BRUNO_CTX,
        });

        expect(yield* profileOf(BRUNO_MEMBER_ID)).toMatchObject({
          email: yield* signInEmailOf(BRUNO_USER_ID),
          shareEmail: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a phone or email that does not look like one",
    Effect.fn(
      function* () {
        const badPhone = yield* runMutator(memberProfileClientMutators.updateContact, {
          args: { phone: "call me" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const badEmail = yield* runMutator(memberProfileClientMutators.updateContact, {
          args: { email: "bruno at reintersect" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          failsWith(badPhone, { argumentName: "phone", message: "Enter a phone number." }),
        ).toBe(true);
        expect(
          failsWith(badEmail, { argumentName: "email", message: "Enter an email address." }),
        ).toBe(true);
        expect(yield* profileOf(BRUNO_MEMBER_ID)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never writes another member's contact",
    Effect.fn(
      function* () {
        const result = yield* runMutator(memberProfileClientMutators.updateContact, {
          args: { phone: "+353 87 123 4567" },
          ctx: FORGED_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* profileOf(FABIA_MEMBER_ID)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] memberProfile.clearBanner", () => {
  it.effect(
    "removes the banner and its accent, and creates nothing when there is no profile",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(memberProfileClientMutators.clearBanner, { args: {}, ctx: BRUNO_CTX });

        expect(yield* profileOf(BRUNO_MEMBER_ID)).toBeNull();

        yield* db.memberProfile.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            bio: "Keep me",
            bannerImage: `${BRUNO_MEMBER_ID}/profile-banner/one`,
            bannerAccent: "#773aed",
          },
        });

        yield* runMutator(memberProfileClientMutators.clearBanner, { args: {}, ctx: BRUNO_CTX });

        expect(yield* profileOf(BRUNO_MEMBER_ID)).toMatchObject({
          bio: "Keep me",
          bannerImage: null,
          bannerAccent: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
