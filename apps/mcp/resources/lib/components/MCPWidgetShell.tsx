import type { FC, ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { ErrorBoundary, Image, useWidget } from "mcp-use/react";
import { APP_URL } from "../../../src/constants";
import "../../styles.css";
import { captureException, init as initSentry } from "@sentry/react";

initSentry({
  // we have to do this shit inline because the mcp-use library doesn't support Sentry out of the box
  dsn: "https://749a35f76b6601aba8e3914d582c1098@o4508829613686784.ingest.de.sentry.io/4511191573987408",
  sendDefaultPii: true,
  environment: "development",
  release: "unspecified",
});

export interface MCPWidgetShellProps {
  children: ReactNode;
  title: string;
  href?: string;
}

export const MCPWidgetShell: FC<MCPWidgetShellProps> = ({ children, title, href }) => {
  const { openExternal } = useWidget();

  return (
    <div className="flex flex-col gap-4 p-4 rounded-lg border border-border !bg-background">
      <div className="flex items-center justify-start gap-2">
        <Image src={"/favicon.png"} alt="Reintersect" className="w-6 h-6" />
        <h1 className="text-lg font-semibold">{title}</h1>
        {href && (
          <button
            type="button"
            onClick={() => openExternal(`${APP_URL}${href}`)}
            className="ml-auto flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            View in app <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
      <div className="flex-1 bg-muted/50 rounded-md p-2 text-muted-foreground">
        <ErrorBoundary
          fallback={<div>Something went wrong</div>}
          onError={(error, errorInfo) => {
            captureException(error, {
              extra: {
                errorInfo,
              },
            });
          }}
        >
          {children}
        </ErrorBoundary>
      </div>
    </div>
  );
};
