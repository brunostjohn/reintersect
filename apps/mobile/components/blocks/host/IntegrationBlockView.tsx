import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { IntegrationBlockAudienceSlot } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { LayoutChangeEvent } from "react-native";
import type { BlockFrameHost } from "@/components/blocks/core/types";
import { m } from "@reintersect/copy/messages";
import { hostModeOf, scheduleStaleRefresh } from "@reintersect/tiptap/isomorphic/blockUiView";
import { IntegrationBlockFallback } from "@reintersect/tiptap/react-native";
import * as Sentry from "@sentry/react-native";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { BlockUiTree } from "@/components/blocks/core/BlockUiTree";
import { BlockScope } from "@/components/blocks/core/context";
import { useBlockSessionValue } from "@/components/blocks/core/session";
import { IntegrationBlockStore } from "@/components/blocks/core/store";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { useInstalledApps } from "@/components/blocks/core/useInstalledApps";
import { BlockAttribution } from "@/components/blocks/frame/BlockAttribution";
import { BlockInactiveLine } from "./BlockInactiveLine";
import { BlockLockLine } from "./BlockLockLine";
import { rememberBlockHeight, rememberedBlockHeight } from "./blockHeights";
import { useBlockRowHost } from "./rowHost";
import { useIntegrationBlockActions } from "./useIntegrationBlockActions";
import { useIntegrationBlockData } from "./useIntegrationBlockData";

const NO_AUDIENCE_SLOTS: ReadonlyArray<IntegrationBlockAudienceSlot> = [];

export interface IntegrationBlockViewProps {
  readonly attrs: IntegrationBlockAttrs;
  readonly interactive: boolean;
}

const fallbackFooter = ({ attribution, fromDevInstall, inactive }: BlockFrameHost) => {
  const attributed = attribution?.system !== true;

  if (!attributed && inactive === undefined) return undefined;

  return (
    <>
      {attributed ? (
        <BlockAttribution attribution={attribution} fromDevInstall={fromDevInstall} />
      ) : null}
      {inactive === undefined ? null : (
        <BlockInactiveLine reason={inactive} app={attribution?.name} />
      )}
    </>
  );
};

const LiveIntegrationBlock = ({ attrs, interactive }: IntegrationBlockViewProps) => {
  const host = useBlockRowHost(attrs.blockId, interactive);
  const { row, viewer, viewerValues, tallies, failed } = useIntegrationBlockData(
    attrs.blockId,
    host.hosted,
  );
  const actions = useIntegrationBlockActions();
  const { attributionOf } = useInstalledApps();
  const openUrl = useBlockOpenLink();
  const [store] = useState(() => new IntegrationBlockStore(attrs.blockId));
  const heightKey = { blockId: attrs.blockId, width: host.width };
  const mode = hostModeOf({
    mutationsEnabled: interactive,
    editing: false,
    readOnly: row?.readOnly === true,
  });
  const session = useBlockSessionValue({
    mode,
    block: row,
    viewer,
    viewerValues,
    tallies,
    actions,
    onOpenUrl: openUrl,
  });
  const frame = useMemo(
    (): BlockFrameHost => ({
      attribution: row?.attribution ?? attributionOf(attrs.appId),
      bare: false,
      fromDevInstall:
        row?.developerMemberId !== undefined && row.developerMemberId !== viewer?.memberId,
      inactive: row?.inactive,
    }),
    [row, attributionOf, attrs.appId, viewer?.memberId],
  );
  const staleAfter =
    row && !row.final && mode.kind !== "static" && host.live
      ? (row.staleAfter ?? undefined)
      : undefined;
  const { refresh } = actions;

  useEffect(() => {
    if (staleAfter === undefined || !refresh) return;

    return scheduleStaleRefresh({
      staleAfter,
      now: Date.now(),
      refresh: () => refresh(attrs.blockId),
    });
  }, [staleAfter, refresh, attrs.blockId]);

  const reopen =
    row?.final && row.reopenable && row.canReopen && mode.kind === "interactive"
      ? () => actions.reopen(row.id)
      : undefined;
  const footer = fallbackFooter(frame);
  const rememberHeight = ({ nativeEvent }: LayoutChangeEvent) =>
    rememberBlockHeight(heightKey, nativeEvent.layout.height);

  return (
    <BlockScope
      session={session}
      store={store}
      frame={frame}
      audienceSlots={row?.audienceSlots ?? NO_AUDIENCE_SLOTS}
      width={host.width}
      live={host.live}
    >
      {row ? (
        <View onLayout={rememberHeight} onStartShouldSetResponderCapture={host.wake}>
          <BlockUiTree
            tree={row.tree}
            fallback={
              <IntegrationBlockFallback
                title={attrs.title}
                summary={row.summary || attrs.summary}
                notice={m.integration_blocks_load_failed()}
                footer={footer}
              />
            }
          />
          {row.final && !row.readOnly ? <BlockLockLine onReopen={reopen} /> : null}
        </View>
      ) : (
        <View
          testID="integrationBlockPending"
          style={{ minHeight: rememberedBlockHeight(heightKey) }}
          onStartShouldSetResponderCapture={host.wake}
        >
          <IntegrationBlockFallback
            title={attrs.title}
            summary={attrs.summary}
            notice={failed ? m.integration_blocks_load_failed() : undefined}
            footer={footer}
          />
        </View>
      )}
    </BlockScope>
  );
};

export const IntegrationBlockView = ({ attrs, interactive }: IntegrationBlockViewProps) => (
  <Sentry.ErrorBoundary
    fallback={() => (
      <IntegrationBlockFallback
        title={attrs.title}
        summary={attrs.summary}
        notice={m.integration_blocks_load_failed()}
        footer={<BlockAttribution />}
      />
    )}
  >
    <LiveIntegrationBlock attrs={attrs} interactive={interactive} />
  </Sentry.ErrorBoundary>
);

export const renderIntegrationBlock = (attrs: IntegrationBlockAttrs) => (
  <IntegrationBlockView key={attrs.blockId} attrs={attrs} interactive />
);

export const renderIntegrationBlockPreview = (attrs: IntegrationBlockAttrs) => (
  <IntegrationBlockView key={attrs.blockId} attrs={attrs} interactive={false} />
);
