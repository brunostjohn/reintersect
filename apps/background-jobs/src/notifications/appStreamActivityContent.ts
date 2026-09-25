import type { Prisma } from "@reintersect/database";
import type { AppStreamEpisode } from "#notifications/appStreamActivityLoader";
import { getAppStreamPermalink, getConversationPermalink } from "@reintersect/effect/schema";
import { resolveActorAvatarUrl } from "@reintersect/effect/services";
import { appStreamAvatar, appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, pipe } from "effect";
import { notificationExcerpt } from "#notifications/notificationExcerpt";
import { NotificationKeys } from "#notifications/utils";

const APP_STREAM_EXCERPT_LENGTH = 200;

export const APP_STREAM_SELECT = {
  avatarKey: true,
  avatarToolkitSlug: true,
  avatarUrl: true,
  id: true,
  name: true,
  revokedAt: true,
  teamId: true,
  team: { select: { slug: true } },
} satisfies Prisma.AppStreamSelect;

interface AppStreamSource {
  avatarKey: string | null;
  avatarToolkitSlug: string | null;
  avatarUrl: string | null;
  id: string;
  name: string;
  teamId: string;
  team: { slug: string };
}

interface AppStreamCopyOptions {
  conversationCount: number;
  delivery: "digest" | "instant";
  eventCount: number;
  latestExcerpt: string;
  latestTitle: string;
  newConversationCount: number;
  streamName: string;
  titles: string[];
}

const appStreamCopy = ({
  conversationCount,
  delivery,
  eventCount,
  latestExcerpt,
  latestTitle,
  newConversationCount,
  streamName,
  titles,
}: AppStreamCopyOptions) => {
  if (conversationCount === 1) {
    return {
      subject: `${streamName} · ${latestTitle}`,
      body: eventCount > 1 ? `${eventCount} updates · ${latestExcerpt}` : latestExcerpt,
    };
  }

  if (delivery === "instant") {
    return {
      subject: `${streamName} · ${latestTitle}`,
      body: `${latestExcerpt}\n+${conversationCount - 1} more conversations`,
    };
  }

  const hiddenCount = conversationCount - titles.length;
  const summary =
    newConversationCount === conversationCount
      ? `${conversationCount} new conversations`
      : `${conversationCount} conversations updated`;

  return {
    subject: `${streamName} · ${summary}`,
    body: [...titles, ...(hiddenCount > 0 ? [`and ${hiddenCount} more`] : [])].join("\n"),
  };
};

interface BuildAppStreamContentOptions {
  delivery: "digest" | "instant";
  episode: AppStreamEpisode;
  firstActivityId: string;
  stream: AppStreamSource;
  throughActivityId: string;
}

export const buildAppStreamContent = Effect.fn("AppStreamActivityNotification.buildContent")(
  function* ({
    delivery,
    episode: { conversationCount, conversations, eventCount, latest, newConversationCount },
    firstActivityId,
    stream,
    throughActivityId,
  }: BuildAppStreamContentOptions) {
    const single = conversationCount === 1;

    const latestText = yield* convertToPlainText(
      latest.kind === "reply" ? "comments" : "posts",
      latest.content,
    );
    const avatar = yield* resolveActorAvatarUrl({ avatar: appStreamAvatar(stream), cdn: "apollo" });
    const copy = appStreamCopy({
      conversationCount,
      delivery,
      eventCount,
      latestExcerpt: notificationExcerpt(latestText, APP_STREAM_EXCERPT_LENGTH),
      latestTitle: latest.title,
      newConversationCount,
      streamName: stream.name,
      titles: pipe(
        conversations,
        Array.map(({ title }) => title),
      ),
    });
    const postKeys = single ? [NotificationKeys.post(latest.postId)] : [];

    return {
      ...copy,
      avatar: Option.getOrUndefined(avatar),
      redirectUrl: single
        ? getConversationPermalink({
            origin: appUrl,
            postId: latest.postId,
            teamSlug: stream.team.slug,
          })
        : getAppStreamPermalink({
            appStreamId: stream.id,
            origin: appUrl,
            teamSlug: stream.team.slug,
          }),
      tags: ["circles", "apps"],
      deleteKeys: [
        NotificationKeys.team(stream.teamId),
        NotificationKeys.appStream(stream.id),
        ...postKeys,
      ],
      readKeys: [NotificationKeys.appStream(stream.id), ...postKeys],
      data: {
        workflow: "app-stream-activity",
        workflowVariant: single ? "single" : "multiple",
        browserTag: `app-stream-activity:${stream.id}`,
        browserRenotify: delivery === "instant",
        delivery,
        circleId: stream.teamId,
        appStreamId: stream.id,
        appStreamName: stream.name,
        firstActivityId,
        throughActivityId,
        conversationCount,
        newConversationCount,
        eventCount,
        conversations,
        ...(single ? { postId: latest.postId } : {}),
      },
    };
  },
);
