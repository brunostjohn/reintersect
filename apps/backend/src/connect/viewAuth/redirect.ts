import type { ConnectViewTarget } from "#connect/viewContext";
import type { ViewerSignInOutcome } from "./types";
import {
  CONNECT_VIEW_GATE_PARAM,
  CONNECT_VIEW_HANDOFF_PARAM,
  connectViewAuthPath,
} from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { Match } from "effect";

export interface ViewerSignInRedirectOptions extends ConnectViewTarget {
  readonly outcome: ViewerSignInOutcome;
}

export const viewerSignInRedirect = ({
  connectionId,
  key,
  outcome,
}: ViewerSignInRedirectOptions) => {
  const url = new URL(connectViewAuthPath({ connectionId, key }), shareUrl);

  Match.value(outcome).pipe(
    Match.discriminatorsExhaustive("result")({
      granted: ({ handoff }) => url.searchParams.set(CONNECT_VIEW_HANDOFF_PARAM, handoff),
      not_member: ({ handoff }) => url.searchParams.set(CONNECT_VIEW_HANDOFF_PARAM, handoff),
      pending: ({ result }) => url.searchParams.set(CONNECT_VIEW_GATE_PARAM, result),
      failed: ({ result }) => url.searchParams.set(CONNECT_VIEW_GATE_PARAM, result),
    }),
  );

  return url.toString();
};
