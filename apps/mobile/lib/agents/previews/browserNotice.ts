import type { PreviewPresentationKind } from "./types";
import { m } from "@reintersect/copy/messages";

export interface BrowserNotice {
  readonly title: string;
  readonly body: string;
  readonly working: boolean;
}

interface BrowserNoticeOptions {
  readonly presentation: PreviewPresentationKind;
  readonly opensPage: boolean;
  readonly targetId: string | null;
  readonly previewCount: number;
  readonly agent: string;
}

export const browserNotice = ({
  presentation,
  opensPage,
  targetId,
  previewCount,
  agent,
}: BrowserNoticeOptions): BrowserNotice | undefined => {
  if (opensPage || presentation === "link") return undefined;

  if (targetId === null) {
    return previewCount > 0
      ? undefined
      : {
          title: m.agents_panel_browser_empty_title(),
          body: m.agents_panel_browser_empty_body({ agent }),
          working: false,
        };
  }

  if (presentation === "waiting") {
    return {
      title: m.agents_panel_browser_waiting_title(),
      body: m.agents_panel_browser_waiting_body(),
      working: true,
    };
  }

  if (presentation === "idle") {
    return {
      title: m.agents_panel_browser_idle_title(),
      body: m.agents_panel_browser_idle_body({ agent }),
      working: false,
    };
  }

  return {
    title: m.agents_panel_browser_gone_title(),
    body: m.agents_panel_browser_gone_body({ agent }),
    working: false,
  };
};
