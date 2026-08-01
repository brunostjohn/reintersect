import { Image, McpUseProvider, useWidget, type WidgetMetadata } from "mcp-use/react";
import { type FC, useState } from "react";
import { z } from "zod";
import { commonWidgetDef, MCPWidgetShell } from "../lib";

const authorSchema = z.object({
  id: z.string(),
  user: z.object({
    id: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    image: z.string().optional(),
  }),
});

const nestedReplySchema = z.object({
  id: z.string(),
  content: z.string(),
  createdAt: z.string(),
  author: authorSchema,
});

const replySchema = z.object({
  id: z.string(),
  content: z.string(),
  createdAt: z.string(),
  author: authorSchema,
  replies: z.array(nestedReplySchema),
});

const propSchema = z.object({
  replies: z.array(replySchema),
  workspaceId: z.string(),
  circleId: z.string(),
  conversationId: z.string(),
  circle: z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    emoji: z.string(),
    slug: z.string(),
  }),
});

type Props = z.infer<typeof propSchema>;
type Reply = z.infer<typeof replySchema>;
type NestedReply = z.infer<typeof nestedReplySchema>;

export const widgetMetadata: WidgetMetadata = {
  description: "Display replies to a conversation",
  props: propSchema,
  ...commonWidgetDef({
    invoking: "Fetching conversation replies...",
    invoked: "Conversation replies fetched.",
  }),
};

const AuthorAvatar: FC<{
  firstName: string;
  lastName: string;
  image?: string;
  size?: "sm" | "md";
}> = ({ firstName, lastName, image, size = "md" }) => {
  const [imageError, setImageError] = useState(false);
  const sizeClass = size === "sm" ? "w-6 h-6" : "w-8 h-8";
  const textSize = size === "sm" ? "text-[10px]" : "text-xs";

  if (image && !imageError) {
    return (
      <Image
        src={image}
        alt={firstName}
        className={`${sizeClass} rounded-full`}
        onError={() => setImageError(true)}
      />
    );
  }

  return (
    <div className={`${sizeClass} bg-muted rounded-full flex items-center justify-center`}>
      <p className={`${textSize} font-medium`}>
        {firstName.charAt(0).toUpperCase()}
        {lastName.charAt(0).toUpperCase()}
      </p>
    </div>
  );
};

const formatDate = (dateString: string) =>
  new Date(dateString).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const NestedReplyItem: FC<{ reply: NestedReply }> = ({ reply }) => (
  <div className="flex gap-2 pl-4 border-l-2 border-border">
    <AuthorAvatar
      firstName={reply.author.user.firstName}
      lastName={reply.author.user.lastName}
      image={reply.author.user.image}
      size="sm"
    />
    <div className="flex flex-col gap-0.5 flex-1 min-w-0">
      <div className="flex items-center gap-1.5">
        <p className="text-xs font-medium">
          {reply.author.user.firstName} {reply.author.user.lastName}
        </p>
        <p className="text-[10px] text-muted-foreground">{formatDate(reply.createdAt)}</p>
      </div>
      <p className="text-xs text-muted-foreground whitespace-pre-wrap">{reply.content}</p>
    </div>
  </div>
);

const ReplyItem: FC<{ reply: Reply; isLast: boolean }> = ({ reply, isLast }) => (
  <div>
    <div className="flex gap-2">
      <AuthorAvatar
        firstName={reply.author.user.firstName}
        lastName={reply.author.user.lastName}
        image={reply.author.user.image}
      />
      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="text-sm font-medium">
            {reply.author.user.firstName} {reply.author.user.lastName}
          </p>
          <p className="text-xs text-muted-foreground">{formatDate(reply.createdAt)}</p>
        </div>
        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{reply.content}</p>
      </div>
    </div>

    {reply.replies.length > 0 && (
      <div className="flex flex-col gap-2 mt-2 ml-4">
        {reply.replies.map((nested) => (
          <NestedReplyItem key={nested.id} reply={nested} />
        ))}
      </div>
    )}

    {!isLast && (
      <div className="mt-3 mb-2 px-4">
        <hr />
      </div>
    )}
  </div>
);

const RepliesSkeleton: FC = () => (
  <div className="flex flex-col gap-4">
    {Array.from({ length: 3 }).map((_, i) => (
      <div key={i} className="flex gap-2">
        <div className="w-8 h-8 bg-muted rounded-full animate-pulse shrink-0" />
        <div className="flex flex-col gap-1.5 flex-1">
          <div className="flex items-center gap-1.5">
            <div className="w-20 h-3 bg-muted rounded-sm animate-pulse" />
            <div className="w-16 h-3 bg-muted rounded-sm animate-pulse" />
          </div>
          <div className="w-full h-4 bg-muted rounded-sm animate-pulse" />
          <div className="w-2/3 h-4 bg-muted rounded-sm animate-pulse" />
        </div>
      </div>
    ))}
  </div>
);

const GetConversationReplies: FC = () => {
  const { props, isPending } = useWidget<Props>();

  return (
    <McpUseProvider autoSize>
      <MCPWidgetShell
        title={props?.circle ? `Replies in ${props.circle.emoji} ${props.circle.name}` : "Replies"}
        href={
          props?.circle
            ? `/circles/${props.circle.slug}/conversations/${props.conversationId}?orgId=${props.workspaceId}`
            : undefined
        }
      >
        <div className="flex flex-col gap-3 max-h-[400px] overflow-y-auto">
          {isPending || !props ? (
            <RepliesSkeleton />
          ) : (
            <>
              {props.replies.map((reply, index) => (
                <ReplyItem
                  key={reply.id}
                  reply={reply}
                  isLast={index === props.replies.length - 1}
                />
              ))}
              {props.replies.length === 0 && (
                <div className="flex flex-col gap-2 items-center justify-center h-full py-10">
                  <p className="text-sm text-muted-foreground">No replies yet.</p>
                </div>
              )}
            </>
          )}
        </div>
      </MCPWidgetShell>
    </McpUseProvider>
  );
};

export default GetConversationReplies;
