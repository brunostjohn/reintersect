import type { AppStream } from "@/components/circles/types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";

export const APP_STREAM_UNSEEN_LIMIT = 100;

export const unseenLabel = (count: number) =>
  count >= APP_STREAM_UNSEEN_LIMIT ? "99+" : `${count}`;

export const isStreamSubscribed = (stream: AppStream) => stream.subscriptions?.subscribed ?? true;

interface AppStreamUnseenOptions {
  stream: AppStream;
  teamId: string;
  membershipCreatedAt: number;
  counted: boolean;
}

export const useAppStreamUnseen = ({
  stream,
  teamId,
  membershipCreatedAt,
  counted,
}: AppStreamUnseenOptions) => {
  const after = stream.subscriptions?.lastSeenAt ?? Math.max(stream.createdAt, membershipCreatedAt);
  const [unseen, details] = useQuery(
    counted &&
      queries.appStreams.unseenConversations({
        teamId,
        appStreamId: stream.id,
        after,
        limit: APP_STREAM_UNSEEN_LIMIT,
      }),
  );

  return {
    complete: !counted || details.type === "complete",
    count: counted ? (unseen?.length ?? 0) : 0,
  };
};
