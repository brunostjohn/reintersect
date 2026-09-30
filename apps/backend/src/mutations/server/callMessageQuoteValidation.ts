import type { QuoteCallMessageSource } from "@reintersect/tiptap/isomorphic";
import type { SessionCtx } from "@reintersect/zero/helpers";
import { PrismaService } from "@reintersect/database";
import { displayNameForParticipant } from "@reintersect/effect/calls";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Option, Schema } from "effect";

const decodeStoredChatBody = Schema.decode(Schema.parseJson(JsonContentSchema));

const AUTHOR_SELECT = {
  kind: true,
  guestName: true,
  member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
} as const;

const unreadableCallMessageQuote = () =>
  new InvalidArgumentException({
    argumentName: "content",
    message: "Quotes must reference a call chat message you can read",
  });

const changedCallMessageQuote = () =>
  new InvalidArgumentException({
    argumentName: "content",
    message: "The quoted message has changed. Select it again.",
  });

interface CallMessageQuoteContentOptions {
  readonly source: QuoteCallMessageSource;
  readonly ctx: SessionCtx;
}

export const loadCallMessageQuoteContent = Effect.fn("callMessageQuoteValidation.loadContent")(
  function* ({ source, ctx }: CallMessageQuoteContentOptions) {
    const db = yield* PrismaService;

    const message = yield* db.callChatMessage
      .findFirst({
        where: {
          id: source.id,
          callId: source.callId,
          call: {
            postId: source.postId,
            team: {
              slug: source.teamSlug,
              teamMembers: {
                some: {
                  memberId: ctx.memberId,
                  disabled: false,
                  member: {
                    userId: ctx.userId,
                    organizationId: ctx.orgId,
                    deactivated: false,
                    user: { firstName: { not: null }, lastName: { not: null } },
                  },
                },
              },
            },
          },
        },
        select: { body: true, createdAt: true, participant: { select: AUTHOR_SELECT } },
      })
      .pipe(
        Effect.flatMap((row) =>
          Option.fromNullable(row).pipe(Effect.mapError(unreadableCallMessageQuote)),
        ),
      );

    if (
      displayNameForParticipant(message.participant) !== source.authorName ||
      message.createdAt.getTime() !== source.sentAt
    ) {
      return yield* changedCallMessageQuote();
    }

    return yield* decodeStoredChatBody(message.body).pipe(
      Effect.catchTag("ParseError", () => Effect.fail(changedCallMessageQuote())),
    );
  },
);
