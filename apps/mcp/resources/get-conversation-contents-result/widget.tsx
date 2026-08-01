import { Image, McpUseProvider, useWidget, type WidgetMetadata } from "mcp-use/react";
import { type FC, useState } from "react";
import { z } from "zod";
import { commonWidgetDef, MCPWidgetShell } from "../lib";

const propSchema = z.object({
  id: z.string(),
  author: z.object({
    id: z.string(),
    user: z.object({
      id: z.string(),
      firstName: z.string(),
      lastName: z.string(),
      image: z.string().optional(),
    }),
  }),
  title: z.string(),
  content: z.string(),
  createdAt: z.string(),
  replyCount: z.number(),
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
  description: "Display the contents of a conversation",
  props: propSchema,
  ...commonWidgetDef({
    invoking: "Fetching conversation contents...",
    invoked: "Conversation contents fetched.",
  }),
};

const AuthorAvatar: FC<{ firstName: string; lastName: string; image?: string }> = ({
  firstName,
  lastName,
  image,
}) => {
  const [imageError, setImageError] = useState(false);

  if (image && !imageError) {
    return (
      <Image
        src={image}
        alt={firstName}
        className="w-8 h-8 rounded-full"
        onError={() => setImageError(true)}
      />
    );
  }

  return (
    <div className="w-8 h-8 bg-muted rounded-full flex items-center justify-center">
      <p className="text-xs font-medium">
        {firstName.charAt(0).toUpperCase()}
        {lastName.charAt(0).toUpperCase()}
      </p>
    </div>
  );
};

const ContentsSkeleton: FC = () => (
  <div className="flex flex-col gap-3">
    <div className="flex items-center gap-2">
      <div className="w-8 h-8 bg-muted rounded-full animate-pulse" />
      <div className="w-24 h-4 bg-muted rounded-sm animate-pulse" />
    </div>
    <div className="w-3/4 h-5 bg-muted rounded-sm animate-pulse" />
    <div className="flex flex-col gap-1.5">
      <div className="w-full h-4 bg-muted rounded-sm animate-pulse" />
      <div className="w-full h-4 bg-muted rounded-sm animate-pulse" />
      <div className="w-2/3 h-4 bg-muted rounded-sm animate-pulse" />
    </div>
    <div className="w-20 h-3 bg-muted rounded-sm animate-pulse" />
  </div>
);

const GetConversationContents: FC = () => {
  const { props, isPending, openExternal } = useWidget<Props>();

  const formattedDate = props?.createdAt
    ? new Date(props.createdAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : undefined;

  return (
    <McpUseProvider autoSize>
      <MCPWidgetShell
        title={props?.circle ? `${props.circle.emoji} ${props.circle.name}` : "Conversation"}
        href={
          props?.circle
            ? `/circles/${props.circle.slug}/conversations/${props.id}?orgId=${props.workspaceId}`
            : undefined
        }
      >
        {isPending || !props ? (
          <ContentsSkeleton />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <AuthorAvatar
                firstName={props.author.user.firstName}
                lastName={props.author.user.lastName}
                image={props.author.user.image}
              />
              <div className="flex flex-col">
                <p className="text-sm font-medium">
                  {props.author.user.firstName} {props.author.user.lastName}
                </p>
                {formattedDate && <p className="text-xs text-muted-foreground">{formattedDate}</p>}
              </div>
            </div>

            <p className="text-md font-bold text-primary">{props.title}</p>

            <p className="text-sm text-muted-foreground whitespace-pre-wrap">{props.content}</p>

            <div className="flex items-center gap-1 pt-1">
              <button
                type="button"
                onClick={() =>
                  openExternal(
                    `/circles/${props.circle.slug}/conversations/${props.id}?orgId=${props.workspaceId}`,
                  )
                }
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                {props.replyCount} {props.replyCount === 1 ? "reply" : "replies"}
              </button>
            </div>
          </div>
        )}
      </MCPWidgetShell>
    </McpUseProvider>
  );
};

export default GetConversationContents;
