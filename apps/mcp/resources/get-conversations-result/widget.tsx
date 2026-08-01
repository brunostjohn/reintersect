import { Image, McpUseProvider, useWidget, type WidgetMetadata } from "mcp-use/react";
import { type FC, useState } from "react";
import { z } from "zod";
import { commonWidgetDef, MCPWidgetShell } from "../lib";

const propSchema = z.object({
  conversations: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      author: z.object({
        id: z.string(),
        user: z.object({
          id: z.string(),
          firstName: z.string(),
          lastName: z.string(),
          image: z.string().optional(),
        }),
      }),
      createdAt: z.string(),
      aiGeneratedSummary: z.string().optional(),
      hasMore: z.boolean(),
      nextCursor: z.string().optional(),
    }),
  ),
  workspaceId: z.string(),
  circleId: z.string(),
  circle: z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    emoji: z.string(),
    slug: z.string(),
  }),
});

type Props = z.infer<typeof propSchema>;

export const widgetMetadata: WidgetMetadata = {
  description: "Display a list of conversations",
  props: propSchema,
  ...commonWidgetDef({
    invoking: "Fetching conversations...",
    invoked: "Conversations fetched.",
  }),
};

const Conversation: FC<{ conversation: Props["conversations"][number]; isLast: boolean }> = ({
  isLast,
  conversation: { title, aiGeneratedSummary, author },
}) => {
  const [imageError, setImageError] = useState(false);

  const handleImageError = () => {
    setImageError(true);
  };

  return (
    <div>
      <div className="flex items-center gap-1 mb-1">
        {author.user.image && !imageError && (
          <Image
            src={author.user.image}
            alt={author.user.firstName}
            width={32}
            height={32}
            onError={handleImageError}
          />
        )}
        {(!author.user.image || imageError) && (
          <div className="w-6 h-6 bg-muted rounded-full flex items-center justify-center">
            <p className="text-xs font-medium">
              {author.user.firstName.charAt(0).toUpperCase()}
              {author.user.lastName.charAt(0).toUpperCase()}
            </p>
          </div>
        )}
        <p className="text-sm font-medium">
          {author.user.firstName} {author.user.lastName}
        </p>
      </div>
      <p className="text-md font-bold mb-1 text-primary">{title}</p>
      <p className="text-sm text-muted-foreground">{aiGeneratedSummary}</p>
      {!isLast && (
        <div className="mt-3 mb-2 px-4">
          <hr />
        </div>
      )}
    </div>
  );
};

const ConversationSkeleton: FC<{ isLast: boolean }> = ({ isLast }) => (
  <div>
    <div className="flex items-center gap-1 mb-1">
      <div className="w-6 h-6 bg-muted rounded-full animate-pulse" />
      <div className="w-24 h-4 bg-muted rounded-sm animate-pulse" />
    </div>
    <div className="w-3/4 h-5 bg-muted rounded-sm animate-pulse mb-1" />
    <div className="flex flex-col gap-1">
      <div className="w-full h-4 bg-muted rounded-sm animate-pulse" />
      <div className="w-2/3 h-4 bg-muted rounded-sm animate-pulse" />
    </div>
    {!isLast && (
      <div className="mt-3 mb-2 px-4">
        <hr />
      </div>
    )}
  </div>
);

const ConversationsList: FC<{ conversations: Props["conversations"] }> = ({ conversations }) => {
  if (conversations.length === 0) {
    return (
      <div className="flex flex-col gap-2 items-center justify-center h-full py-10">
        <p className="text-sm text-muted-foreground">No conversations found in this circle.</p>
      </div>
    );
  }

  return (
    <>
      {conversations.map((conversation, index) => (
        <Conversation
          key={conversation.id}
          conversation={conversation}
          isLast={index === conversations.length - 1}
        />
      ))}
    </>
  );
};

const GetConversationsResult: FC = () => {
  const { props, isPending } = useWidget<Props>();

  return (
    <McpUseProvider autoSize>
      <MCPWidgetShell
        title={
          props?.circle
            ? `Conversations in ${props?.circle?.emoji} ${props?.circle?.name}`
            : "Conversations"
        }
        href={
          props?.circle ? `/circles/${props.circle.slug}?orgId=${props.workspaceId}` : undefined
        }
      >
        <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto">
          {isPending || !props ? (
            Array.from({ length: 3 }).map((_, i) => (
              <ConversationSkeleton key={i} isLast={i === 2} />
            ))
          ) : (
            <ConversationsList conversations={props.conversations} />
          )}
        </div>
      </MCPWidgetShell>
    </McpUseProvider>
  );
};

export default GetConversationsResult;
