import type { FC } from "react";
import { McpUseProvider, useWidget, type WidgetMetadata } from "mcp-use/react";
import z from "zod";
import { commonWidgetDef, MCPWidgetShell } from "../lib";

const propSchema = z.object({
  circles: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      emoji: z.string(),
      slug: z.string(),
    }),
  ),
  orgId: z.string(),
});

type Props = z.infer<typeof propSchema>;

export const widgetMetadata: WidgetMetadata = {
  description: "Display a list of circles",
  props: propSchema,
  ...commonWidgetDef({
    invoking: "Fetching circles...",
    invoked: "Circles fetched.",
  }),
};

const CirclesSkeleton = () =>
  Array(3)
    .fill(0)
    .map((_, i) => (
      <div key={i} className="flex items-center justify-start gap-2">
        <div className="w-6 h-6 bg-muted rounded-sm flex items-center justify-center animate-pulse"></div>
        <div className="w-full h-4 bg-muted rounded-sm animate-pulse"></div>
      </div>
    ));

interface CircleProps {
  name: string;
  emoji: string;
  slug: string;
}

const Circle: FC<CircleProps> = ({ name, emoji, slug }) => {
  const {
    openExternal,
    props: { orgId },
  } = useWidget<Props>();

  return (
    <button
      type={"button"}
      onClick={() => {
        openExternal(`/circles/${slug}?orgId=${orgId}`);
      }}
      className="flex items-center justify-start gap-2"
    >
      <div className="w-6 h-6 bg-muted rounded-sm flex items-center justify-center">{emoji}</div>
      <p className="text-sm font-medium">{name}</p>
    </button>
  );
};

const GetCirclesResult: FC = () => {
  const { props, isPending } = useWidget<Props>();

  return (
    <McpUseProvider autoSize>
      <MCPWidgetShell title="Your circles" href="/">
        <div className="flex flex-col gap-3 p-1">
          {isPending || !props || !props.circles ? (
            <CirclesSkeleton />
          ) : (
            props?.circles?.map((circle) => (
              <Circle key={circle.id} name={circle.name} emoji={circle.emoji} slug={circle.slug} />
            ))
          )}
        </div>
      </MCPWidgetShell>
    </McpUseProvider>
  );
};

export default GetCirclesResult;
