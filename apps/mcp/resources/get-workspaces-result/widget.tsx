import type { FC } from "react";
import { Image, McpUseProvider, useWidget, type WidgetMetadata } from "mcp-use/react";
import { useState } from "react";
import z from "zod";
import { commonWidgetDef, MCPWidgetShell } from "../lib";

const propSchema = z.object({
  workspaces: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      imageUrl: z.string().optional(),
      lastUsed: z.boolean().optional(),
    }),
  ),
});

type Props = z.infer<typeof propSchema>;

export const widgetMetadata: WidgetMetadata = {
  description: "Display a list of workspaces",
  props: propSchema,
  ...commonWidgetDef({
    invoking: "Fetching workspaces...",
    invoked: "Workspaces fetched.",
  }),
};

const WorkspacesSkeleton = () =>
  Array(3)
    .fill(0)
    .map((_, i) => (
      <div key={i} className="flex items-center justify-start gap-2">
        <div className="w-6 h-6 bg-muted rounded-sm flex items-center justify-center animate-pulse"></div>
        <div className="w-full h-4 bg-muted rounded-sm animate-pulse"></div>
      </div>
    ));

interface WorkspaceProps {
  name: string;
  imageUrl?: string;
  lastUsed?: boolean;
}

const Workspace: FC<WorkspaceProps> = ({ name, imageUrl, lastUsed }) => {
  const [imageError, setImageError] = useState(false);

  const handleImageError = () => {
    setImageError(true);
  };

  return (
    <div className="flex items-center justify-start gap-2">
      {imageUrl && !imageError && (
        <Image
          src={imageUrl}
          alt={name}
          onError={handleImageError}
          className="w-6 h-6 rounded-sm"
        />
      )}
      {(!imageUrl || imageError) && (
        <div className="w-6 h-6 bg-muted rounded-sm flex items-center justify-center">
          <p className="text-xs font-medium">
            {name.charAt(0).toUpperCase()}
            {name.charAt(1).toUpperCase()}
          </p>
        </div>
      )}
      <p className="text-sm font-medium">{name}</p>
      {lastUsed && (
        <p className="ml-auto text-xs text-muted-foreground border border-border rounded-full px-2 py-0.5">
          Last used
        </p>
      )}
    </div>
  );
};

const GetWorkspacesResult: FC = () => {
  const { props, isPending } = useWidget<Props>();

  return (
    <McpUseProvider autoSize>
      <MCPWidgetShell title="Your workspaces" href="/auth/pick-org">
        <div className="flex flex-col gap-3 p-1">
          {isPending || !props || !props.workspaces ? (
            <WorkspacesSkeleton />
          ) : (
            props?.workspaces?.map((workspace) => (
              <Workspace
                key={workspace.id}
                name={workspace.name}
                imageUrl={workspace.imageUrl}
                lastUsed={workspace.lastUsed}
              />
            ))
          )}
        </div>
      </MCPWidgetShell>
    </McpUseProvider>
  );
};

export default GetWorkspacesResult;
