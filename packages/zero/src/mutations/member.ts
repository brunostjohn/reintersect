import { TransactionService } from "@reintersect/effect/clientServices";
import { profileName } from "@reintersect/effect/clientUtils";
import { Array, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException } from "#effect/errors";

export const SETUP_ITEM_SLUGS = [
  "plan",
  "invite",
  "integrations",
  "connectors",
  "first-post",
  "decision",
  "domain",
] as const;
export const SetupItemSlugSchema = Schema.Literal(...SETUP_ITEM_SLUGS);
export type SetupItemSlug = typeof SetupItemSlugSchema.Type;

export const TimeZoneSchema = Schema.String.pipe(
  Schema.pattern(/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/u),
  Schema.maxLength(64),
);

export const memberClientMutators = {
  setTimeZone: defineEffectMutator(
    Schema.Struct({ timeZone: TimeZoneSchema }),
    Effect.fn("member.setTimeZone.client")(function* ({ args: { timeZone }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      yield* tx.mutate.member.update({ id: memberId, timeZone });
    }),
  ),
  updateProfile: defineEffectMutator(
    Schema.Struct({
      firstName: Schema.optional(Schema.String),
      lastName: Schema.optional(Schema.String),
      subtitle: Schema.optional(Schema.String),
    }),
    Effect.fn("member.updateProfile.client")(function* ({
      args: { firstName, lastName, subtitle },
      ctx: { memberId, userId },
    }) {
      const tx = yield* TransactionService;

      // Trim all string fields
      const trimmedFirstName = firstName?.trim();
      const trimmedLastName = lastName?.trim();
      const trimmedSubtitle = subtitle?.trim();

      if (trimmedFirstName !== undefined && trimmedFirstName.length === 0) {
        return yield* new InvalidArgumentException({
          argumentName: "firstName",
          message: "First name cannot be empty",
        });
      }
      if (trimmedLastName !== undefined && trimmedLastName.length === 0) {
        return yield* new InvalidArgumentException({
          argumentName: "lastName",
          message: "Last name cannot be empty",
        });
      }

      if (trimmedFirstName !== undefined || trimmedLastName !== undefined) {
        // Fetch current user to get existing names for computing full name
        const currentUser = yield* tx
          .run(builder.user.where("id", "=", userId).one())
          .pipe(Effect.andThen(Option.fromNullable));

        // Compute the new full name
        const effectiveFirstName = trimmedFirstName ?? currentUser.firstName ?? "";
        const effectiveLastName = trimmedLastName ?? currentUser.lastName ?? "";
        const name = profileName({
          firstName: effectiveFirstName,
          lastName: effectiveLastName,
        });

        yield* tx.mutate.user.update({
          id: userId,
          firstName: trimmedFirstName,
          lastName: trimmedLastName,
          name,
        });
      }

      if (trimmedSubtitle !== undefined) {
        yield* tx.mutate.member.update({
          id: memberId,
          subtitle: trimmedSubtitle,
        });
      }
    }),
  ),
  dismissSetupChecklist: defineEffectMutator(
    Schema.Struct({
      dismissedAt: Schema.Int,
    }),
    Effect.fn("member.dismissSetupChecklist.client")(function* ({
      args: { dismissedAt },
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.member
            .where("id", "=", memberId)
            .where("userId", "=", userId)
            .where("organizationId", "=", orgId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.member.update({
        id: memberId,
        setupChecklistDismissedAt: dismissedAt,
      });
    }),
  ),
  restoreSetupChecklist: defineEffectMutator(
    Schema.Struct({}),
    Effect.fn("member.restoreSetupChecklist.client")(function* ({
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.member
            .where("id", "=", memberId)
            .where("userId", "=", userId)
            .where("organizationId", "=", orgId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.member.update({
        id: memberId,
        setupChecklistDismissedAt: null,
      });
    }),
  ),
  skipSetupItem: defineEffectMutator(
    Schema.Struct({
      slug: SetupItemSlugSchema,
    }),
    Effect.fn("member.skipSetupItem.client")(function* ({
      args: { slug },
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;

      const member = yield* tx
        .run(
          builder.member
            .where("id", "=", memberId)
            .where("userId", "=", userId)
            .where("organizationId", "=", orgId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (Array.contains(member.setupSkippedItems, slug)) return;

      yield* tx.mutate.member.update({
        id: memberId,
        setupSkippedItems: Array.append(member.setupSkippedItems, slug),
      });
    }),
  ),
  unskipSetupItem: defineEffectMutator(
    Schema.Struct({
      slug: SetupItemSlugSchema,
    }),
    Effect.fn("member.unskipSetupItem.client")(function* ({
      args: { slug },
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;

      const member = yield* tx
        .run(
          builder.member
            .where("id", "=", memberId)
            .where("userId", "=", userId)
            .where("organizationId", "=", orgId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (!Array.contains(member.setupSkippedItems, slug)) return;

      yield* tx.mutate.member.update({
        id: memberId,
        setupSkippedItems: Array.filter(member.setupSkippedItems, (item) => item !== slug),
      });
    }),
  ),
};
