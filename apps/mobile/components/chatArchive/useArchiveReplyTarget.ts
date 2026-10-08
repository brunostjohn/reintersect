import type { ArchiveMessage } from "./types";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { useArchive } from "./archiveContext";
import { useFindArchiveMessage } from "./archiveMessageIndex";
import { archiveMessageId } from "./archiveReplies";

interface ArchiveReplyTargetOptions {
  message: ArchiveMessage;
  replyToSourceMessageId: string;
}

export const useArchiveReplyTarget = ({
  message,
  replyToSourceMessageId,
}: ArchiveReplyTargetOptions) => {
  const { circleSlug } = useArchive();
  const findMessage = useFindArchiveMessage();
  const source = {
    importId: message.importId,
    sourceChannelId: message.sourceChannelId,
    sourceMessageId: replyToSourceMessageId,
  };
  const loaded = findMessage(source);
  const hashedId = useQuery({
    enabled: loaded === undefined,
    queryFn: () => Effect.runPromise(archiveMessageId(source)),
    queryKey: [
      "chatArchiveMessageId",
      source.importId,
      source.sourceChannelId,
      source.sourceMessageId,
    ],
    staleTime: Number.POSITIVE_INFINITY,
  });
  const [fetched, details] = useZeroQuery(
    loaded === undefined &&
      hashedId.data !== undefined &&
      queries.chatArchive.messageById({ circleSlug, id: hashedId.data }),
  );

  return {
    missing: loaded === undefined && details.type === "complete" && fetched === undefined,
    target: loaded ?? fetched,
  };
};
