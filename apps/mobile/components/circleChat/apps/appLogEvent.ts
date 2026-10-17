import type { JSONContent } from "@tiptap/core";
import type { AppLogEvent, AppLogReactionTarget, AppLogSourceRow, AppLogThreadCard } from "./types";
import { m } from "@reintersect/copy/messages";
import { conversationTitleText } from "@reintersect/effect/clientUtils";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";
import { actorIdentity } from "@/components/chat/model/actorIdentity";
import { messageContent } from "@/components/chat/model/rowContent";
import { conversationTitle } from "@/components/chat/model/rowLabels";
import { groupReactionActors, teamReactionActor } from "@/components/reactions/reactionActors";

const APP_LOG_LINE_CHARS = 140;

const isExpandable = (content: JSONContent, text: string) => {
  const blocks = content.content ?? [];

  return (
    text.length > APP_LOG_LINE_CHARS ||
    blocks.length > 1 ||
    Array.some(blocks, ({ type }) => type !== "paragraph")
  );
};

const personaOf = (row: AppLogSourceRow) =>
  row.commentId === null ? row.post?.author : row.comment?.author;

const streamPersona = (row: AppLogSourceRow) =>
  Option.getOrNull(
    Option.map(Option.fromNullable(row.appStream), (appStream) => ({
      id: row.appStreamId,
      kind: "app" as const,
      appStream,
    })),
  );

const eventSource = (row: AppLogSourceRow) =>
  row.commentId === null ? Option.fromNullable(row.post) : Option.fromNullable(row.comment);

const reactionTarget = (postId: string, commentId: string | null): AppLogReactionTarget =>
  commentId === null ? { kind: "post", postId } : { kind: "comment", postId, commentId };

const eventReactions = (row: AppLogSourceRow) =>
  (row.commentId === null ? row.post?.reactions : row.comment?.reactions) ?? [];

const postTitle = (
  post: NonNullable<AppLogSourceRow["post"]>,
  card: AppLogThreadCard | undefined,
) =>
  card?.titleText ??
  Option.getOrNull(
    conversationTitleText({
      written: plainTextFromContent(post.title as JSONContent | undefined),
      machine: post.aiGeneratedTitle,
    }),
  );

interface AppLogEventOptions {
  readonly row: AppLogSourceRow;
  readonly teamSlug: string;
  readonly card: AppLogThreadCard | undefined;
}

export const appLogEvent = ({ row, teamSlug, card }: AppLogEventOptions): AppLogEvent | undefined =>
  pipe(
    Option.all({ post: Option.fromNullable(row.post), source: eventSource(row) }),
    Option.map(({ post, source }) => {
      const content = messageContent(source.content);
      const text = plainTextFromContent(content);
      const identity = actorIdentity(personaOf(row) ?? streamPersona(row), {
        fallbackId: row.appStreamId,
        teamSlug,
      });

      return {
        key: row.id,
        createdAt: row.createdAt,
        appStreamId: row.appStreamId,
        identity,
        name: identity.name ?? row.appStream?.name ?? m.circles_apps_app_chip(),
        text,
        content,
        memoKey: `${source.id}:${source.updatedAt}`,
        expandable: isExpandable(content, text),
        thread: {
          id: post.id,
          title: conversationTitle(postTitle(post, card)),
          moved: post.promotedAt != null,
          anchorEntryId: post.streamEntry?.id ?? null,
        },
        target: reactionTarget(post.id, row.commentId),
        reactions: groupReactionActors(eventReactions(row), teamReactionActor),
      };
    }),
    Option.getOrUndefined,
  );
