import type { QuoteCallMessageSource } from "@reintersect/tiptap/isomorphic";
import type { SessionCtx } from "@reintersect/zero/helpers";
import { displayNameForParticipant } from "@reintersect/effect/calls";
import { TransactionService } from "@reintersect/effect/clientServices";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { hasActiveTeamMemberBySession } from "@reintersect/zero/helpers";
import { Effect, Option, Schema } from "effect";
import { syncedParticipantDisplay } from "#mutations/server/callQuoteValidation";

const decodeStoredChatBody = Schema.decode(Schema.parseJson(JsonContentSchema));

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
    const tx = yield* TransactionService;

    const message = yield* tx
      .run(
        builder.callChatMessage
          .where("id", "=", source.id)
          .where("callId", "=", source.callId)
          .whereExists("call", (call) =>
            call
              .where("postId", "=", source.postId)
              .whereExists("team", (team) =>
                hasActiveTeamMemberBySession(ctx)(team.where("slug", "=", source.teamSlug)),
              ),
          )
          .related("participant", (participant) =>
            participant.related("member", (member) => member.related("user").one()).one(),
          )
          .one(),
      )
      .pipe(
        Effect.flatMap((row) =>
          Option.fromNullable(row).pipe(Effect.mapError(unreadableCallMessageQuote)),
        ),
      );
    const authorName = Option.map(Option.fromNullable(message.participant), (author) =>
      displayNameForParticipant(syncedParticipantDisplay(author)),
    );

    if (!Option.contains(authorName, source.authorName) || message.createdAt !== source.sentAt) {
      return yield* changedCallMessageQuote();
    }

    return yield* decodeStoredChatBody(message.body).pipe(
      Effect.catchTag("ParseError", () => Effect.fail(changedCallMessageQuote())),
    );
  },
);
