import {
  type CallSummaryTarget,
  decodeCallSummaryTargetParam,
  encodeCallSummaryTargetParam,
} from "@reintersect/effect/schema/externalReferences";

export const RECAP_TARGET_ATTRIBUTE = "data-recap-target";

export const RECAP_TEXT_ATTRIBUTE = "data-recap-text";

export const RECAP_TEXT_SKIP_ATTRIBUTE = "data-recap-text-skip";

export const recapTargetAttributes = (target: CallSummaryTarget) => ({
  [RECAP_TARGET_ATTRIBUTE]: encodeCallSummaryTargetParam(target),
});

export const recapTargetOf = (element: Element) =>
  decodeCallSummaryTargetParam(element.getAttribute(RECAP_TARGET_ATTRIBUTE));
