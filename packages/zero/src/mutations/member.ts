import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { nextWarmup, profileName } from "@reintersect/effect/clientUtils";
import {
  CUSTOM_STATUS_TEXT_MAX,
  isFutureWithin,
  MEMBER_STATUS_UNTIL_MAX,
  MemberPresenceOverrideSchema,
  MemberStatusDurationSchema,
  ReactionKeyFromString,
  TimeInputSourceSchema,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException } from "#effect/errors";
import { CircleAgentModelArgsSchema } from "#mutations/org";
import { decisionQueries } from "#queries/decisions";
import { postQueries } from "#queries/posts";
import { repliesQueries } from "#queries/replies";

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

export const PresenceOverrideArgsSchema = Schema.Struct({
  override: Schema.NullOr(MemberPresenceOverrideSchema),
  until: Schema.NullOr(Schema.Int),
  duration: Schema.optional(MemberStatusDurationSchema),
  source: Schema.optional(TimeInputSourceSchema),
});

export const CustomStatusArgsSchema = Schema.Struct({
  emoji: Schema.String,
  text: Schema.NullOr(Schema.String),
  until: Schema.NullOr(Schema.Int),
  duration: Schema.optional(MemberStatusDurationSchema),
  source: Schema.optional(TimeInputSourceSchema),
});

export const requireStatusUntil = Effect.fn("member.requireStatusUntil")(function* (
  until: number | null,
) {
  const now = yield* Clock.currentTimeMillis;

  if (until === null || isFutureWithin({ until, now, max: MEMBER_STATUS_UNTIL_MAX })) return;

  return yield* new InvalidArgumentException({
    argumentName: "until",
    message: "A status must end in the future and within a year.",
  });
});

export const requireSelfMember = (ctx: SessionCtx) =>
  Effect.gen(function* () {
    const tx = yield* TransactionService;

    return yield* tx
      .run(
        builder.member
          .where("id", "=", ctx.memberId)
          .where("userId", "=", ctx.userId)
          .where("organizationId", "=", ctx.orgId)
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));
  });

const requireStatusEmoji = (emoji: string) =>
  Schema.decode(ReactionKeyFromString)(emoji).pipe(
    Effect.mapError(
      () =>
        new InvalidArgumentException({ argumentName: "emoji", message: "Choose a valid emoji." }),
    ),
  );

const normalizeStatusText = (text: string | null) =>
  Option.fromNullable(text).pipe(
    Option.map((value) => value.trim()),
    Option.filter((value) => value.length > 0),
    Option.getOrNull,
    Effect.succeed,
    Effect.filterOrFail(
      (value) => value === null || value.length <= CUSTOM_STATUS_TEXT_MAX,
      () =>
        new InvalidArgumentException({
          argumentName: "text",
          message: `A status can be at most ${CUSTOM_STATUS_TEXT_MAX} characters.`,
        }),
    ),
  );

export const memberClientMutators = {
  setTimeZone: defineEffectMutator(
    Schema.Struct({ timeZone: TimeZoneSchema }),
    Effect.fn("member.setTimeZone.client")(function* ({
      args: { timeZone },
      ctx: { memberId, userId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.member.update({ id: memberId, timeZone });

      const schedule = yield* tx
        .run(builder.modelLimitSchedule.where("userId", "=", userId).one())
        .pipe(Effect.map(Option.fromNullable));
      const scheduleUpdate = schedule.pipe(
        Option.filter((row) => row.timeZone !== timeZone),
        Option.flatMap(({ enabled, resetMinute, weekdays }) =>
          nextWarmup({ resetMinute, weekdays, timeZone, after: new Date(now) }).pipe(
            Option.map(({ sendAt }) => ({
              userId,
              timeZone,
              nextRunAt: enabled ? sendAt.getTime() : null,
              updatedAt: now,
            })),
          ),
        ),
      );

      yield* Effect.transposeMapOption(scheduleUpdate, (update) =>
        tx.mutate.modelLimitSchedule.update(update),
      );
    }),
  ),
  setAgentInitiationsEnabled: defineEffectMutator(
    Schema.Struct({ enabled: Schema.Boolean }),
    Effect.fn("member.setAgentInitiationsEnabled.client")(function* ({ args: { enabled }, ctx }) {
      const tx = yield* TransactionService;

      yield* requireSelfMember(ctx);

      yield* tx.mutate.member.update({ id: ctx.memberId, agentInitiationsEnabled: enabled });
    }),
  ),
  setPresenceOverride: defineEffectMutator(
    PresenceOverrideArgsSchema,
    Effect.fn("member.setPresenceOverride.client")(function* ({ args: { override, until }, ctx }) {
      const tx = yield* TransactionService;

      yield* requireSelfMember(ctx);
      yield* requireStatusUntil(override === null ? null : until);

      yield* tx.mutate.member.update({
        id: ctx.memberId,
        presenceOverride: override,
        presenceOverrideUntil: override === null ? null : until,
      });
    }),
  ),
  setCustomStatus: defineEffectMutator(
    CustomStatusArgsSchema,
    Effect.fn("member.setCustomStatus.client")(function* ({ args: { emoji, text, until }, ctx }) {
      const tx = yield* TransactionService;

      yield* requireSelfMember(ctx);
      yield* requireStatusEmoji(emoji);
      yield* requireStatusUntil(until);
      const customStatusText = yield* normalizeStatusText(text);

      yield* tx.mutate.member.update({
        id: ctx.memberId,
        customStatusEmoji: emoji,
        customStatusText,
        customStatusUntil: until,
      });
    }),
  ),
  clearCustomStatus: defineEffectMutator(
    Schema.Struct({}),
    Effect.fn("member.clearCustomStatus.client")(function* ({ ctx }) {
      const tx = yield* TransactionService;

      yield* requireSelfMember(ctx);

      yield* tx.mutate.member.update({
        id: ctx.memberId,
        customStatusEmoji: null,
        customStatusText: null,
        customStatusUntil: null,
      });
    }),
  ),
  setDndCallsRing: defineEffectMutator(
    Schema.Struct({ enabled: Schema.Boolean }),
    Effect.fn("member.setDndCallsRing.client")(function* ({ args: { enabled }, ctx }) {
      const tx = yield* TransactionService;

      yield* requireSelfMember(ctx);

      yield* tx.mutate.member.update({ id: ctx.memberId, dndCallsRing: enabled });
    }),
  ),
  setCircleAgentModel: defineEffectMutator(
    CircleAgentModelArgsSchema,
    Effect.fn("member.setCircleAgentModel.client")(function* ({
      args: { provider, modelId, reasoningEffort },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* requireSelfMember(ctx);

      yield* tx.mutate.circleAgentMemberModel.upsert({
        memberId: ctx.memberId,
        provider,
        modelId,
        reasoningEffort,
        updatedAt: now,
      });
    }),
  ),
  clearCircleAgentModel: defineEffectMutator(
    Schema.Struct({}),
    Effect.fn("member.clearCircleAgentModel.client")(function* ({ ctx }) {
      const tx = yield* TransactionService;

      yield* requireSelfMember(ctx);

      const existing = yield* tx.run(
        builder.circleAgentMemberModel.where("memberId", "=", ctx.memberId).one(),
      );

      if (existing === undefined) return;

      yield* tx.mutate.circleAgentMemberModel.delete({ memberId: ctx.memberId });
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
    Effect.fn("member.dismissSetupChecklist.client")(function* ({ args: { dismissedAt }, ctx }) {
      const tx = yield* TransactionService;

      yield* requireSelfMember(ctx);

      yield* tx.mutate.member.update({
        id: ctx.memberId,
        setupChecklistDismissedAt: dismissedAt,
      });
    }),
  ),
  completeSetupChecklist: defineEffectMutator(
    Schema.Struct({ completedAt: Schema.Int, skippedItems: Schema.Array(SetupItemSlugSchema) }),
    Effect.fn("member.completeSetupChecklist.client")(function* ({
      args: { completedAt, skippedItems },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const member = yield* requireSelfMember(ctx);
      if (member.setupChecklistCompletedAt != null || member.setupChecklistDismissedAt != null)
        return;

      if (!Array.every(skippedItems, (slug) => Array.contains(member.setupSkippedItems, slug))) {
        return yield* new InvalidArgumentException({
          argumentName: "skippedItems",
          message: "Setup checklist skips must be saved before completion",
        });
      }
      if (!Array.contains(member.setupSkippedItems, "first-post")) {
        const post = yield* tx.run(postQueries.authoredInGeneralByMe.fn({ args: {}, ctx }));
        const message = yield* tx.run(repliesQueries.authoredInGeneralByMe.fn({ args: {}, ctx }));
        if (post === undefined && message === undefined) {
          return yield* new InvalidArgumentException({
            argumentName: "completedAt",
            message: "A message in General is required to complete setup",
          });
        }
      }
      if (!Array.contains(member.setupSkippedItems, "decision")) {
        const decisions = yield* tx.run(
          decisionQueries.resolvedByMe.fn({ args: { limit: 1 }, ctx }),
        );
        if (decisions.length === 0) {
          return yield* new InvalidArgumentException({
            argumentName: "completedAt",
            message: "A published decision is required to complete setup",
          });
        }
      }

      yield* tx.mutate.member.update({
        id: ctx.memberId,
        setupChecklistCompletedAt: completedAt,
      });

      return member;
    }),
  ),
  restoreSetupChecklist: defineEffectMutator(
    Schema.Struct({}),
    Effect.fn("member.restoreSetupChecklist.client")(function* ({ ctx }) {
      const tx = yield* TransactionService;

      yield* requireSelfMember(ctx);

      yield* tx.mutate.member.update({
        id: ctx.memberId,
        setupChecklistDismissedAt: null,
      });
    }),
  ),
  skipSetupItem: defineEffectMutator(
    Schema.Struct({
      slug: SetupItemSlugSchema,
    }),
    Effect.fn("member.skipSetupItem.client")(function* ({ args: { slug }, ctx }) {
      const tx = yield* TransactionService;

      const member = yield* requireSelfMember(ctx);

      if (Array.contains(member.setupSkippedItems, slug)) return;

      yield* tx.mutate.member.update({
        id: ctx.memberId,
        setupSkippedItems: Array.append(member.setupSkippedItems, slug),
      });
    }),
  ),
  unskipSetupItem: defineEffectMutator(
    Schema.Struct({
      slug: SetupItemSlugSchema,
    }),
    Effect.fn("member.unskipSetupItem.client")(function* ({ args: { slug }, ctx }) {
      const tx = yield* TransactionService;

      const member = yield* requireSelfMember(ctx);

      if (!Array.contains(member.setupSkippedItems, slug)) return;

      yield* tx.mutate.member.update({
        id: ctx.memberId,
        setupSkippedItems: Array.filter(member.setupSkippedItems, (item) => item !== slug),
      });
    }),
  ),
};
