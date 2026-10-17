import type { JSONContent } from "@tiptap/core";
import { TiptapContentProvider, useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { cn } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { View } from "react-native";
import { BlockRow } from "@/components/blocks/host/rowHost";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { authorIdentity, authorName, hasAuthorChip } from "@/components/posts/AuthorIdentity";
import { CommentReactions } from "@/components/posts/CommentReactions";
import { type Reply, ReplyProvider, usePost, useReply } from "@/components/posts/postContext";
import { ReplyHeader } from "@/components/posts/ReplyHeader";
import { ReplyHint } from "@/components/posts/ReplyHint";
import { useCommentMenuItems } from "@/components/posts/replyMenu";
import { ReactionActorsSheet } from "@/components/reactions/ReactionActorsSheet";
import { groupReactionActors, teamReactionActor } from "@/components/reactions/reactionActors";
import { useReactionActorsSheet } from "@/components/reactions/useReactionActorsSheet";
import { TypingIndicator } from "@/components/TypingIndicator";
import { TextReactionBody } from "@/components/textReactions/TextReactionBody";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";

type ReplyAuthor = Reply["author"];

const REPLY_BODY_INSET_PX = 50;

const SUBREPLY_BODY_INSET_PX = 82;

interface ReplyCardInnerProps {
  rowKey: string | undefined;
  threadAuthor: ReplyAuthor | undefined;
  highlighted: boolean;
  blockStart: boolean;
  blockEnd: boolean;
}

interface CardToneOptions {
  highlighted: boolean;
  selected: boolean;
  internal: boolean;
}

const cardTone = ({ highlighted, selected, internal }: CardToneOptions) => {
  if (highlighted) return "bg-brand-500/10";
  if (selected) return "bg-brand-500/[0.08] dark:bg-brand-400/[0.16]";
  if (internal) return "bg-background";
  return "bg-muted/50";
};

const ReplyCardInner = ({
  rowKey,
  threadAuthor,
  highlighted,
  blockStart,
  blockEnd,
}: ReplyCardInnerProps) => {
  const reply = useReply();
  const { post, threadBlocks, threadTarget, getLastSeenSnapshot, setThreadTarget } = usePost();
  const myMemberId = useMyMemberId();
  const buildMenuItems = useCommentMenuItems();
  const contentOptions = useTiptapContentOptions();
  const reactionActors = useReactionActorsSheet();
  const reactionGroups = groupReactionActors(reply.reactions, teamReactionActor);
  const isSubreply = reply.repliesToId != null;
  const rootReplyId = reply.repliesToId ?? reply.id;
  const selected = threadTarget?.commentId === rootReplyId;
  const name = authorName(reply.author);
  const tone = cardTone({ highlighted, internal: reply.internal, selected });

  const lastSeen = getLastSeenSnapshot("post", post.subscribers?.lastSeenReplyTime);
  const isNew = lastSeen !== null && reply.createdAt > lastSeen && reply.authorId !== myMemberId;

  const thread = {
    authorFirstName: Option.match(authorIdentity(isSubreply ? threadAuthor : reply.author), {
      onNone: () => "",
      onSome: (identity) => identity.firstName,
    }),
    commentId: rootReplyId,
  };

  const targetThread = () => {
    haptics.select();
    setThreadTarget(thread);
  };

  const menuItems = buildMenuItems({
    agentAuthored: hasAuthorChip(reply.author),
    authorId: reply.authorId,
    content: reply.content,
    id: reply.id,
    muted: reply.subscribers?.notificationsMuted === true,
    onReply: targetThread,
    onShowReactions: reactionGroups.length === 0 ? undefined : () => reactionActors.show(),
    rootReplyId,
    triggeredByMemberId: reply.triggeredByMemberId,
  });

  return (
    <View className={cn("px-3", blockStart && "pt-1.5", blockEnd && "pb-1.5")}>
      <View
        className={cn(
          "overflow-hidden border-border border-x",
          selected && "border-zinc-500",
          blockStart && "rounded-t-3xl border-t",
          blockEnd && "rounded-b-3xl border-b",
        )}
      >
        {isSubreply ? <View className="h-px bg-border" /> : null}
        <View testID="replyCard" className={tone}>
          <NativeContextMenu items={menuItems} title={name}>
            <View className="gap-1.5 py-2.5">
              <ReplyHeader
                author={reply.author}
                createdAt={reply.createdAt}
                editedAt={reply.editedAt}
                internal={reply.internal}
                isNew={isNew}
                isSubreply={isSubreply}
                menuItems={menuItems}
                menuTitle={name}
                onReply={targetThread}
              />
              <TiptapContentProvider {...contentOptions} surface="thread">
                <BlockRow
                  rowKey={rowKey}
                  inset={isSubreply ? SUBREPLY_BODY_INSET_PX : REPLY_BODY_INSET_PX}
                  blocks={reply.integrationBlocks}
                  mirrors={threadBlocks?.integrationBlockMirrors}
                >
                  <TextReactionBody
                    content={reply.content as JSONContent}
                    reactions={reply.reactions}
                    className={cn("my-0.5 px-3", isSubreply && "pl-11")}
                    textClassName="text-[17px] leading-[25px]"
                  />
                </BlockRow>
              </TiptapContentProvider>
              <ReplyHint postId={post.id} replyId={reply.id} />
            </View>
          </NativeContextMenu>
          <CommentReactions
            commentId={reply.id}
            postId={post.id}
            reactions={reply.reactions}
            className={cn("-mt-1 px-3 pb-2.5", isSubreply && "pl-11")}
          />
          <ReactionActorsSheet groups={reactionGroups} {...reactionActors.sheet} />
        </View>
        {blockEnd && !selected ? (
          <TypingIndicator
            scope={{ kind: "reply", commentId: rootReplyId, postId: post.id }}
            className={cn("border-border border-t px-3 py-3", tone)}
          />
        ) : null}
      </View>
    </View>
  );
};

export interface ReplyCardProps {
  rowKey?: string;
  reply: Reply;
  threadAuthor?: ReplyAuthor;
  highlighted?: boolean;
  blockStart?: boolean;
  blockEnd?: boolean;
}

export const ReplyCard = ({
  rowKey,
  reply,
  threadAuthor,
  highlighted = false,
  blockStart = true,
  blockEnd = true,
}: ReplyCardProps) => (
  <ReplyProvider reply={reply}>
    <ReplyCardInner
      rowKey={rowKey}
      threadAuthor={threadAuthor}
      highlighted={highlighted}
      blockStart={blockStart}
      blockEnd={blockEnd}
    />
  </ReplyProvider>
);
