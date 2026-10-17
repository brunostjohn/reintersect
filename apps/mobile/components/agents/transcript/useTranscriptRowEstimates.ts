import type { LegendListState } from "@legendapp/list/react-native";
import type { AgentTranscriptRow } from "./TranscriptRowView";
import { useCallback, useMemo, useRef } from "react";
import { useWindowDimensions } from "react-native";
import {
  chainDisclosureKey,
  readDisclosure,
  resolveOpen,
} from "@/components/agents/chain/chainDisclosure";
import { useEstimateAudit } from "@/lib/lists/estimateAudit";
import { recordRowHeight, rememberedRowHeight } from "@/lib/lists/rowHeights";
import { transcriptRowSize } from "./transcriptRowSize";
import { transcriptRowType } from "./transcriptRows";

const SHEET_DETENT_SHARE = 0.5;

const SHEET_LIST_CHROME = 160;

type TranscriptSurface = "screen" | "sheet";

interface TranscriptRowEstimatesOptions {
  readonly scope: string;
  readonly readOnly: boolean;
  readonly surface: TranscriptSurface;
}

interface MeasuredRow {
  readonly itemKey: string;
  readonly size: number;
}

interface ListFrame {
  readonly width: number;
  readonly height: number;
}

const measuredHeights = new Map<TranscriptSurface, number>();

const estimatedHeight = (surface: TranscriptSurface, windowHeight: number) =>
  measuredHeights.get(surface) ??
  (surface === "sheet"
    ? Math.round(windowHeight * SHEET_DETENT_SHARE) - SHEET_LIST_CHROME
    : windowHeight);

export const useTranscriptRowEstimates = (options: TranscriptRowEstimatesOptions) => {
  const screen = useWindowDimensions();
  const latest = useRef(options);
  const width = useRef(screen.width);
  const { surface } = options;

  latest.current = options;

  const formula = useCallback((row: AgentTranscriptRow) => {
    const { scope, readOnly } = latest.current;

    return transcriptRowSize({
      row,
      width: width.current,
      readOnly,
      chainOpen: (segment, active) =>
        resolveOpen(readDisclosure(chainDisclosureKey(scope, segment.key)), active),
    });
  }, []);

  const audit = useEstimateAudit<AgentTranscriptRow>({
    scope: options.scope,
    typeOf: transcriptRowType,
    estimate: formula,
  });
  const listSize = useMemo(
    () => ({ width: screen.width, height: estimatedHeight(surface, screen.height) }),
    [screen.width, screen.height, surface],
  );

  const estimateItem = useCallback(
    (row: AgentTranscriptRow) =>
      rememberedRowHeight({ scope: latest.current.scope, width: width.current, key: row.key }) ??
      formula(row),
    [formula],
  );

  const recordItem = useCallback(({ itemKey, size }: MeasuredRow) => {
    recordRowHeight({ scope: latest.current.scope, width: width.current, key: itemKey, size });
  }, []);

  return {
    listSize,
    estimateItem,
    recordItem,
    measureList: (frame: ListFrame) => {
      width.current = frame.width;
      const { surface: measuredSurface } = latest.current;
      const tallest = Math.max(frame.height, measuredHeights.get(measuredSurface) ?? 0);

      if (tallest > 0) measuredHeights.set(measuredSurface, tallest);
    },
    auditList: (state: LegendListState | undefined) => {
      if (state !== undefined) audit?.(state);
    },
  };
};
