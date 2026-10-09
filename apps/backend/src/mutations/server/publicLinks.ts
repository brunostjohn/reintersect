import type { PublicLink } from "@reintersect/database/generatedClient";
import { invalidatePublicLinks } from "@reintersect/background-jobs";
import { generateShareToken } from "@reintersect/effect/calls";
import { TransactionService } from "@reintersect/effect/clientServices";
import { PublicLinksDisabledError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { inAccessibleTeamBySession, ownedAgentConversation } from "@reintersect/zero/helpers";
import {
  CreatePublicLinkArgsSchema,
  publicLinkClientMutators,
  RotatePublicLinkArgsSchema,
  StopPublicLinkArgsSchema,
} from "@reintersect/zero/mutations";
import { Effect, Option } from "effect";
import { buildPublicLinkSnapshot, writePublicLinkSnapshot } from "#publicLinks/snapshot/index";
import { defineServerEffectMutator } from "#zero/effect/server";

const requirePublicLinksEnabled = Effect.fn("publicLinks.requireEnabled.server")(function* (
  orgId: string,
) {
  const tx = yield* TransactionService;

  const organization = yield* tx
    .run(builder.organization.where("id", "=", orgId).one())
    .pipe(Effect.andThen(Option.fromNullable));

  if (!organization.publicLinksEnabled) return yield* new PublicLinksDisabledError();
});

interface FreezePublicLinkOptions {
  readonly id: string;
  readonly placeholder: string;
}

const freezePublicLink = Effect.fn("publicLinks.freeze.server")(function* ({
  id,
  placeholder,
}: FreezePublicLinkOptions) {
  const tx = yield* TransactionService;

  const link = yield* tx.run(builder.publicLink.where("id", "=", id).one());

  if (link === undefined || link.token !== placeholder) return Option.none();

  const token = yield* generateShareToken;
  const { json, media, sourceCount } = yield* buildPublicLinkSnapshot({ link, token });

  yield* tx.mutate.publicLink.update({
    id,
    token,
    sourceCountAtSnapshot: Option.getOrElse(sourceCount, () => link.sourceCountAtSnapshot),
  });
  yield* defer(writePublicLinkSnapshot({ publicLinkId: id, token, json, media }));

  return Option.some(link);
});

const linkEventProperties = ({
  id,
  kind,
  postId,
  agentConversationId,
  passportMemberId,
}: Pick<PublicLink, "id" | "kind" | "postId" | "agentConversationId" | "passportMemberId">) => ({
  link_kind: kind,
  target_link_id: id,
  target_source_id: postId ?? agentConversationId ?? passportMemberId ?? "",
});

const shareEventProperties = (
  link: Pick<
    PublicLink,
    | "id"
    | "kind"
    | "postId"
    | "agentConversationId"
    | "passportMemberId"
    | "includeReplies"
    | "includePeople"
  >,
) => ({
  ...linkEventProperties(link),
  include_replies: link.includeReplies,
  include_people: link.includePeople,
});

export const publicLinkServerMutators = {
  create: defineServerEffectMutator(
    CreatePublicLinkArgsSchema,
    Effect.fn("publicLinks.create.server")(function* ({ args: { id, token, ...restArgs }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* requirePublicLinksEnabled(ctx.orgId);
      yield* publicLinkClientMutators.create.effect({ args: { id, token, ...restArgs }, ctx });

      const frozen = yield* freezePublicLink({ id, placeholder: token });

      if (Option.isNone(frozen)) return;

      const link = frozen.value;
      const session = analytics.sessionFromCtx(ctx, { circleId: link.teamId ?? undefined });

      yield* defer(session.capture("public_link_created", shareEventProperties(link)));
    }),
  ),
  rotate: defineServerEffectMutator(
    RotatePublicLinkArgsSchema,
    Effect.fn("publicLinks.rotate.server")(function* ({ args: { id, token, ...restArgs }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      yield* requirePublicLinksEnabled(ctx.orgId);

      const previous = yield* tx
        .run(builder.publicLink.where("id", "=", id).where("organizationId", "=", ctx.orgId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* publicLinkClientMutators.rotate.effect({ args: { id, token, ...restArgs }, ctx });

      const frozen = yield* freezePublicLink({ id, placeholder: token });

      if (Option.isNone(frozen)) return;

      const link = frozen.value;
      const session = analytics.sessionFromCtx(ctx, { circleId: link.teamId ?? undefined });

      yield* defer(
        invalidatePublicLinks({ links: [{ kind: previous.kind, token: previous.token }] }),
      );
      yield* defer(session.capture("public_link_rotated", shareEventProperties(link)));
    }),
  ),
  stop: defineServerEffectMutator(
    StopPublicLinkArgsSchema,
    Effect.fn("publicLinks.stop.server")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const link = yield* tx
        .run(builder.publicLink.where("id", "=", id).where("organizationId", "=", ctx.orgId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const readable = yield* tx.run(
        builder.publicLink
          .where("id", "=", id)
          .where(({ cmp, exists, or }) =>
            or(
              exists("post", inAccessibleTeamBySession(ctx)),
              exists("agentConversation", ownedAgentConversation(ctx)),
              cmp("passportMemberId", "=", ctx.memberId),
            ),
          )
          .one(),
      );

      yield* publicLinkClientMutators.stop.effect({ args: { id }, ctx });

      const session = analytics.sessionFromCtx(ctx, { circleId: link.teamId ?? undefined });

      yield* defer(invalidatePublicLinks({ links: [{ kind: link.kind, token: link.token }] }));
      yield* defer(
        session.capture("public_link_stopped", {
          ...linkEventProperties(link),
          stopped_by: readable === undefined ? "admin" : "sharer",
        }),
      );
    }),
  ),
};
