import type { PanelTabProps } from "@/components/agents/panel/types";
import type { AddressResolution, CodingPreviewRow } from "@/lib/agents/previews/types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { View } from "react-native";
import { PanelErrorState } from "@/components/agents/panel/PanelStates";
import { clampTabTitle } from "@/components/agents/panel/panelTabs";
import { ReviewStateView } from "@/components/agents/review/ReviewStateView";
import { agentKindName } from "@/lib/agents/agentKind";
import { browserNotice } from "@/lib/agents/previews/browserNotice";
import { previewLabel, ROOT_PATH, resolveAddress } from "@/lib/agents/previews/previewAddress";
import { planPreviewShow } from "@/lib/agents/previews/previewShow";
import { previewPresentation } from "@/lib/agents/previews/previewStatus";
import { captureMobileEvent } from "@/lib/analytics";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";
import { BrowserAddressBar } from "./BrowserAddressBar";
import { BrowserLivePreview, BrowserPreviewList } from "./BrowserPreviewList";
import { openPreviewPage, previewUrlFor } from "./openPreview";

const NO_PREVIEWS: ReadonlyArray<CodingPreviewRow> = [];

const liveUrl = (preview: CodingPreviewRow | undefined, path: string) =>
  preview !== undefined && previewPresentation({ row: preview, loading: false }) === "live"
    ? previewUrlFor({ hostname: preview.hostname, path })
    : undefined;

export const BrowserTab = ({ tab, panel }: PanelTabProps) => {
  const { conversationId, conversationType, tabs } = panel;
  const zero = useZero();
  const [previews, details] = useQuery(queries.ai.codingPreviews({ conversationId }));
  const rows = previews ?? NO_PREVIEWS;
  const preview = rows.find(({ id }) => id === tab.targetId);
  const path = tab.path ?? ROOT_PATH;
  const presentation = previewPresentation({
    row: preview,
    loading: preview === undefined && details.type !== "complete",
  });
  const url = liveUrl(preview, path);
  const notice = browserNotice({
    presentation,
    opensPage: url !== undefined,
    targetId: tab.targetId,
    previewCount: rows.length,
    agent: agentKindName(conversationType),
  });

  const show = (previewId: string, requestedPath?: string) => {
    const target = rows.find(({ id }) => id === previewId);

    if (target === undefined) return;

    const plan = planPreviewShow({
      tab,
      tabs,
      target,
      requestedPath,
      title: clampTabTitle(previewLabel(target), m.agents_panel_browser_label()),
    });
    const next = liveUrl(target, plan.path);

    if (plan.navigate !== undefined) {
      runMutation(zero.mutate(mutators.panelTab.navigate(plan.navigate)));
    }
    if (plan.activate !== undefined) panel.activate(plan.activate);
    if (next !== undefined) openPreviewPage(next);
    if (!plan.moved) return;

    captureMobileEvent("agent_preview_tab_opened", {
      conversation_id: conversationId,
      agent_kind: conversationType,
      source: "picker",
    });
  };

  const openLive = () => {
    if (url !== undefined) openPreviewPage(url);
  };

  const resolve = (resolution: AddressResolution) => {
    if (resolution.type === "preview") {
      show(resolution.previewId, resolution.path);
      return;
    }

    showToast({
      kind: "error",
      title:
        resolution.type === "invalid"
          ? m.agents_panel_browser_address_invalid()
          : m.agents_panel_browser_previews_only(),
    });
  };

  const content = () => {
    if (details.type === "error") {
      return (
        <PanelErrorState message={m.agents_panel_browser_load_failed()} onRetry={details.retry} />
      );
    }

    if (notice !== undefined) {
      return (
        <ReviewStateView
          testID="browserNotice"
          title={notice.title}
          body={notice.body}
          working={notice.working}
        />
      );
    }

    if (url !== undefined && preview !== undefined) {
      return <BrowserLivePreview preview={preview} url={url} onOpen={() => openPreviewPage(url)} />;
    }

    return tab.targetId === null && rows.length > 0 ? (
      <BrowserPreviewList previews={rows} onPick={show} />
    ) : null;
  };

  return (
    <View testID="browserTab" className="flex-1">
      <BrowserAddressBar
        previews={rows}
        preview={preview}
        path={path}
        canOpen={url !== undefined}
        onPick={show}
        onSubmit={(input) =>
          resolve(resolveAddress({ input, currentPreviewId: preview?.id ?? null, previews: rows }))
        }
        onReload={openLive}
        onOpen={openLive}
      />
      <View className="flex-1">{content()}</View>
    </View>
  );
};
