import type { QuoteSource } from "@reintersect/tiptap/isomorphic";
import type { ReactNode } from "react";
import { useZero } from "@reintersect/database/zero/react";
import { TiptapContentProvider, useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useRouter } from "expo-router";

export interface ConversationQuoteNavigationProps {
  postId: string;
  onRevealPost: () => void;
  children: ReactNode;
}

export const ConversationQuoteNavigation = ({
  postId,
  onRevealPost,
  children,
}: ConversationQuoteNavigationProps) => {
  const options = useTiptapContentOptions();
  const router = useRouter();
  const z = useZero();
  const openElsewhere = options.onPressQuoteSource;

  const onPressQuoteSource = (source: QuoteSource) => {
    if (source.kind === "post" && source.id === postId) {
      onRevealPost();
      return;
    }
    if (source.kind !== "reply") {
      openElsewhere?.(source);
      return;
    }
    z.run(queries.replies.location({ id: source.id }))
      .then((reply) => {
        if (reply?.postId !== postId) {
          openElsewhere?.(source);
          return;
        }
        router.setParams({ parentReplyId: reply.repliesToId ?? undefined, replyId: reply.id });
      })
      .catch((error: unknown) => {
        captureException(error);
        openElsewhere?.(source);
      });
  };

  return (
    <TiptapContentProvider {...options} onPressQuoteSource={onPressQuoteSource}>
      {children}
    </TiptapContentProvider>
  );
};
