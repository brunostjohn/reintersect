import type { ConversationType } from "@reintersect/database/browser";
import type { PanelCapabilities } from "./tabKinds.ts";
import type { AppTabState, PanelTabRow } from "./types.ts";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { embeddedPreviewsSupported } from "$lib/components/agents/panel/browser/embeddedPreviews";
import { MENU_PANEL_TAB_KINDS } from "./tabKinds.ts";

export const NO_APP_TAB: AppTabState = { availability: "absent", title: "" };

export interface PanelCapabilitiesOptions {
  readonly conversationType: ConversationType;
  readonly activity: boolean;
  readonly appTab: AppTabState;
}

export const panelCapabilitiesOf = ({
  conversationType,
  activity,
  appTab,
}: PanelCapabilitiesOptions) => ({
  ...AGENT_CAPABILITIES[conversationType],
  activity,
  browser: embeddedPreviewsSupported(),
  app: appTab.availability === "available",
});

export const restoredTabCapabilities = (capabilities: PanelCapabilities, appTab: AppTabState) => ({
  ...capabilities,
  app: appTab.availability !== "absent",
});

export const withAppTabTitle = (row: PanelTabRow, appTab: AppTabState) =>
  row.kind === "app" && row.title === MENU_PANEL_TAB_KINDS.app.label && appTab.title !== ""
    ? { ...row, title: appTab.title }
    : row;
