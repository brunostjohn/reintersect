import type {
  DispatchOutcome,
  IntegrationBlockActionsAdapter,
  IntegrationBlockMode,
  IntegrationBlockTally,
  IntegrationBlockView,
  IntegrationBlockViewerValue,
  IntegrationBlockVoter,
  SearchOutcome,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { BlockSession } from "./types";
import {
  requestedUrlOf,
  resolveInteraction,
  storedViewerValue,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option, pipe } from "effect";
import { useMemo } from "react";

const FAILED: DispatchOutcome = { status: "failed", reason: "failed" };
const FORBIDDEN: DispatchOutcome = { status: "failed", reason: "forbidden" };
const SEARCH_FAILED: SearchOutcome = { status: "failed" };

export const STATIC_SESSION: BlockSession = {
  mode: { kind: "static" },
  writable: false,
  block: undefined,
  viewer: undefined,
  viewerValue: () => undefined,
  tallies: () => [],
  setViewerValue: () => undefined,
  dispatch: () => Promise.resolve(FORBIDDEN),
  search: () => Promise.resolve(SEARCH_FAILED),
};

export interface BlockSessionOptions {
  readonly mode: IntegrationBlockMode;
  readonly block: IntegrationBlockView | undefined;
  readonly viewer: IntegrationBlockVoter | undefined;
  readonly viewerValues: ReadonlyArray<IntegrationBlockViewerValue>;
  readonly tallies: ReadonlyArray<IntegrationBlockTally> | undefined;
  readonly actions?: IntegrationBlockActionsAdapter;
  readonly onOpenUrl: (url: string) => void;
}

export const useBlockSessionValue = ({
  mode,
  block,
  viewer,
  viewerValues,
  tallies,
  actions,
  onOpenUrl,
}: BlockSessionOptions) =>
  useMemo((): BlockSession => {
    const resolved = resolveInteraction({
      mode,
      block,
      hasActions: actions !== undefined,
      mutationsEnabled: true,
    });
    const writable = resolved.kind === "interactive";
    const openRequestedUrl = (outcome: DispatchOutcome) => {
      const url = requestedUrlOf(outcome);

      if (url) onOpenUrl(url);

      return outcome;
    };

    return {
      mode: resolved,
      writable,
      block,
      viewer,
      viewerValue: (input) =>
        pipe(
          Array.findFirst(viewerValues, (row) => row.input === input),
          Option.map((row) => row.value),
          Option.getOrUndefined,
        ),
      tallies: (input) =>
        tallies === undefined ? undefined : Array.filter(tallies, (row) => row.input === input),
      setViewerValue: (input, value) => {
        if (writable && block && actions) {
          actions.setViewerValue({ blockId: block.id, input, value: storedViewerValue(value) });
        }
      },
      dispatch: (ref, input) =>
        writable && block && actions
          ? actions
              .dispatch({ blockId: block.id, revision: block.revision, ref, input })
              .then(openRequestedUrl, () => FAILED)
          : Promise.resolve(FORBIDDEN),
      search: (ref, query) =>
        block && actions && resolved.kind !== "static"
          ? actions
              .searchOptions({ blockId: block.id, revision: block.revision, ref, query })
              .catch(() => SEARCH_FAILED)
          : Promise.resolve(SEARCH_FAILED),
    };
  }, [mode, block, viewer, viewerValues, tallies, actions, onOpenUrl]);
