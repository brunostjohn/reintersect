import type { MemberProfileField } from "@reintersect/effect/schema";
import type { SessionCtx } from "@reintersect/zero/helpers";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  memberProfileClientMutators,
  UpdateMemberContactArgsSchema,
  UpdateMemberProfileArgsSchema,
} from "@reintersect/zero/mutations";
import { Array, Effect, Option, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

type FieldReader<Row> = readonly [MemberProfileField, (row: Row) => string | boolean | null];

interface ProfileFieldsRow {
  readonly bio: string | null;
  readonly links: ReadonlyArray<string>;
  readonly bannerImage: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly shareEmail: boolean;
}

const PROFILE_FIELDS: ReadonlyArray<FieldReader<ProfileFieldsRow>> = [
  ["banner", (row) => row.bannerImage],
  ["bio", (row) => row.bio],
  ["links", (row) => row.links.join("\n")],
  ["phone", (row) => row.phone],
  ["email", (row) => row.email],
  ["share_email", (row) => row.shareEmail],
];

const EMPTY_PROFILE: ProfileFieldsRow = {
  bio: null,
  links: [],
  bannerImage: null,
  phone: null,
  email: null,
  shareEmail: false,
};

interface ChangedFieldsOptions<Row> {
  readonly readers: ReadonlyArray<FieldReader<Row>>;
  readonly before: Row;
  readonly after: Row;
}

const changedFields = <Row>({ readers, before, after }: ChangedFieldsOptions<Row>) =>
  Array.filterMap(readers, ([field, read]) =>
    read(before) === read(after) ? Option.none() : Option.some(field),
  );

const profileFields = Effect.fn("memberProfile.profileFields")(function* (memberId: string) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.memberProfile.where("memberId", "=", memberId).one())
    .pipe(
      Effect.map(
        (row): ProfileFieldsRow => Option.getOrElse(Option.fromNullable(row), () => EMPTY_PROFILE),
      ),
    );
});

interface CaptureFieldsOptions {
  readonly ctx: SessionCtx;
  readonly fields: ReadonlyArray<MemberProfileField>;
}

const captureProfileUpdate = Effect.fn("memberProfile.captureUpdate")(function* ({
  ctx,
  fields,
}: CaptureFieldsOptions) {
  const analytics = yield* AnalyticsService;

  yield* analytics
    .sessionFromCtx(ctx)
    .capture("member_profile_updated", { fields })
    .pipe(
      defer,
      Effect.when(() => Array.isNonEmptyReadonlyArray(fields)),
    );
});

export const memberProfileServerMutators = {
  update: defineServerEffectMutator(
    UpdateMemberProfileArgsSchema,
    Effect.fn("memberProfile.update.server")(function* ({ args: { bio, links }, ctx }) {
      const before = yield* profileFields(ctx.memberId);

      yield* memberProfileClientMutators.update.effect({ args: { bio, links }, ctx });

      const after = yield* profileFields(ctx.memberId);

      yield* captureProfileUpdate({
        ctx,
        fields: changedFields({ readers: PROFILE_FIELDS, before, after }),
      });
    }),
  ),
  updateContact: defineServerEffectMutator(
    UpdateMemberContactArgsSchema,
    Effect.fn("memberProfile.updateContact.server")(function* ({
      args: { phone, email, shareEmail },
      ctx,
    }) {
      const before = yield* profileFields(ctx.memberId);

      yield* memberProfileClientMutators.updateContact.effect({
        args: { phone, email, shareEmail },
        ctx,
      });

      const after = yield* profileFields(ctx.memberId);

      yield* captureProfileUpdate({
        ctx,
        fields: changedFields({ readers: PROFILE_FIELDS, before, after }),
      });
    }),
  ),
  clearBanner: defineServerEffectMutator(
    Schema.Struct({}),
    Effect.fn("memberProfile.clearBanner.server")(function* ({ args, ctx }) {
      const before = yield* profileFields(ctx.memberId);

      yield* memberProfileClientMutators.clearBanner.effect({ args, ctx });

      yield* captureProfileUpdate({
        ctx,
        fields: before.bannerImage === null ? [] : ["banner"],
      });
    }),
  ),
};
