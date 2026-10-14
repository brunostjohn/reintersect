import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  isLikelyEmail,
  isLikelyPhone,
  MEMBER_BIO_MAX,
  MEMBER_PROFILE_LINK_MAX_LENGTH,
  MEMBER_PROFILE_LINKS_MAX,
  normalizeBio,
  normalizeProfileLink,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException } from "#effect/errors";
import { requireSelfMember } from "#mutations/member";

const CONTACT_INPUT_MAX_LENGTH = 320;

export const UpdateMemberProfileArgsSchema = Schema.Struct({
  bio: Schema.optional(Schema.NullOr(Schema.String.pipe(Schema.maxLength(MEMBER_BIO_MAX * 2)))),
  links: Schema.optional(
    Schema.Array(Schema.String.pipe(Schema.maxLength(MEMBER_PROFILE_LINK_MAX_LENGTH))).pipe(
      Schema.maxItems(MEMBER_PROFILE_LINKS_MAX),
    ),
  ),
});

export const UpdateMemberContactArgsSchema = Schema.Struct({
  phone: Schema.optional(
    Schema.NullOr(Schema.String.pipe(Schema.maxLength(CONTACT_INPUT_MAX_LENGTH))),
  ),
  email: Schema.optional(
    Schema.NullOr(Schema.String.pipe(Schema.maxLength(CONTACT_INPUT_MAX_LENGTH))),
  ),
  shareEmail: Schema.optional(Schema.Boolean),
});

const invalid = (argumentName: string, message: string) =>
  new InvalidArgumentException({ argumentName, message });

const provided = <A>(value: A | undefined) =>
  value === undefined ? Option.none<A>() : Option.some(value);

const requireBio = (bio: string | null) =>
  pipe(
    Option.fromNullable(bio),
    Option.flatMapNullable(normalizeBio),
    Option.getOrNull,
    Effect.succeed,
    Effect.filterOrFail(
      (value) => value === null || value.length <= MEMBER_BIO_MAX,
      () => invalid("bio", `A bio can be at most ${MEMBER_BIO_MAX} characters.`),
    ),
  );

const requireLinks = (links: ReadonlyArray<string>) =>
  Effect.forEach(links, (link) =>
    Option.match(normalizeProfileLink(link), {
      onNone: () => Effect.fail(invalid("links", "A link must be an http or https address.")),
      onSome: Effect.succeed,
    }),
  ).pipe(Effect.map(Array.dedupe));

interface OptionalTextOptions {
  readonly value: string | null;
  readonly argumentName: string;
  readonly valid: (value: string) => boolean;
  readonly message: string;
}

const requireOptionalText = ({ value, argumentName, valid, message }: OptionalTextOptions) =>
  pipe(
    Option.fromNullable(value),
    Option.map((text) => text.trim()),
    Option.filter((text) => text.length > 0),
    Option.getOrNull,
    Effect.succeed,
    Effect.filterOrFail(
      (text) => text === null || valid(text),
      () => invalid(argumentName, message),
    ),
  );

const signInEmail = (ctx: SessionCtx) =>
  Effect.gen(function* () {
    const tx = yield* TransactionService;

    return yield* tx
      .run(builder.user.where("id", "=", ctx.userId).one())
      .pipe(Effect.map((user) => Option.fromNullable(user?.email)));
  });

const EMPTY_PROFILE = {
  bio: null,
  bannerImage: null,
  bannerAccent: null,
  links: [],
  phone: null,
  email: null,
  shareEmail: false,
};

interface ProfileValues {
  readonly bio?: string | null;
  readonly bannerImage?: string | null;
  readonly bannerAccent?: string | null;
  readonly links?: Array<string>;
  readonly phone?: string | null;
  readonly email?: string | null;
  readonly shareEmail?: boolean;
}

const readOwnProfile = (ctx: SessionCtx) =>
  Effect.gen(function* () {
    const tx = yield* TransactionService;

    return yield* tx
      .run(builder.memberProfile.where("memberId", "=", ctx.memberId).one())
      .pipe(Effect.map(Option.fromNullable));
  });

const writeOwnProfile = Effect.fn("memberProfile.write")(function* (
  ctx: SessionCtx,
  values: ProfileValues,
) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const existing = yield* readOwnProfile(ctx);

  yield* Option.match(existing, {
    onNone: () =>
      tx.mutate.memberProfile.insert({
        ...EMPTY_PROFILE,
        ...values,
        memberId: ctx.memberId,
        createdAt: now,
        updatedAt: now,
      }),
    onSome: () =>
      tx.mutate.memberProfile.update({ ...values, memberId: ctx.memberId, updatedAt: now }),
  });
});

export const memberProfileClientMutators = {
  update: defineEffectMutator(
    UpdateMemberProfileArgsSchema,
    Effect.fn("memberProfile.update.client")(function* ({ args: { bio, links }, ctx }) {
      yield* requireSelfMember(ctx);

      const nextBio = yield* Effect.transposeMapOption(provided(bio), requireBio);
      const nextLinks = yield* Effect.transposeMapOption(provided(links), requireLinks);

      yield* writeOwnProfile(ctx, {
        ...Option.match(nextBio, { onNone: () => ({}), onSome: (value) => ({ bio: value }) }),
        ...Option.match(nextLinks, { onNone: () => ({}), onSome: (value) => ({ links: value }) }),
      });
    }),
  ),
  updateContact: defineEffectMutator(
    UpdateMemberContactArgsSchema,
    Effect.fn("memberProfile.updateContact.client")(function* ({
      args: { phone, email, shareEmail },
      ctx,
    }) {
      yield* requireSelfMember(ctx);

      const existing = yield* readOwnProfile(ctx);
      const previousPhone = Option.getOrNull(Option.flatMapNullable(existing, (row) => row.phone));
      const previousEmail = Option.getOrNull(Option.flatMapNullable(existing, (row) => row.email));

      const nextPhone = yield* requireOptionalText({
        value: phone === undefined ? previousPhone : phone,
        argumentName: "phone",
        valid: isLikelyPhone,
        message: "Enter a phone number.",
      });
      const typedEmail = yield* requireOptionalText({
        value: email === undefined ? previousEmail : email,
        argumentName: "email",
        valid: isLikelyEmail,
        message: "Enter an email address.",
      });
      const nextShareEmail = shareEmail ?? Option.exists(existing, (row) => row.shareEmail);
      const fallbackEmail = yield* signInEmail(ctx).pipe(
        Effect.when(() => typedEmail === null && nextShareEmail),
        Effect.map(Option.flatten),
      );

      yield* writeOwnProfile(ctx, {
        phone: nextPhone,
        email: nextShareEmail ? (typedEmail ?? Option.getOrNull(fallbackEmail)) : null,
        shareEmail: nextShareEmail,
      });
    }),
  ),
  clearBanner: defineEffectMutator(
    Schema.Struct({}),
    Effect.fn("memberProfile.clearBanner.client")(function* ({ ctx }) {
      yield* requireSelfMember(ctx);

      const existing = yield* readOwnProfile(ctx);

      yield* writeOwnProfile(ctx, { bannerImage: null, bannerAccent: null }).pipe(
        Effect.when(() => Option.isSome(existing)),
      );
    }),
  ),
};
