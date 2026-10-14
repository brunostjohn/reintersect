import { invalidatePublicLinks } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Array, Effect } from "effect";

export const messagePublicLinks = (messageIds: ReadonlyArray<string>) =>
  builder.publicLink.where("messageId", "IN", [...messageIds]);

export interface PostMessagePublicLinksOptions {
  readonly postId: string;
  readonly messageIds: ReadonlyArray<string>;
}

export const postMessagePublicLinks = ({ postId, messageIds }: PostMessagePublicLinksOptions) =>
  builder.publicLink.where(({ and, cmp, or }) =>
    or(
      cmp("messageId", "IN", [...messageIds]),
      and(
        cmp("postId", "=", postId),
        or(
          cmp("kind", "=", "decision"),
          cmp("kind", "=", "chatConversation"),
          cmp("includeReplies", "=", true),
        ),
      ),
    ),
  );

export interface CorrectedPublicLinksOptions {
  readonly postIds: ReadonlyArray<string>;
  readonly messageIds: ReadonlyArray<string>;
}

export const revalidateCorrectedPublicLinks = Effect.fn("publicLinks.revalidateCorrected")(
  function* ({ postIds, messageIds }: CorrectedPublicLinksOptions) {
    const tx = yield* TransactionService;

    if (!(Array.isNonEmptyReadonlyArray(postIds) || Array.isNonEmptyReadonlyArray(messageIds)))
      return;

    const links = yield* tx.run(
      builder.publicLink.where(({ cmp, or }) =>
        or(
          ...(Array.isNonEmptyReadonlyArray(postIds) ? [cmp("postId", "IN", [...postIds])] : []),
          ...(Array.isNonEmptyReadonlyArray(messageIds)
            ? [cmp("messageId", "IN", [...messageIds])]
            : []),
        ),
      ),
    );

    yield* defer(
      invalidatePublicLinks({ links: Array.map(links, ({ kind, token }) => ({ kind, token })) }),
    );
  },
);
