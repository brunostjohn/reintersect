import type { AppStreamFailureReason } from "@reintersect/database/zero";
import type { AppStreamSettingsRowData } from "./types";

type AppStreamDeliveryTimes = Pick<AppStreamSettingsRowData, "lastEventAt" | "lastFailureAt">;

const FAILURE_REASON_LABELS = {
  invalid_json: "invalid JSON",
  unsupported_content_type: "unsupported content type",
  unrecognized_payload: "unrecognized payload",
  invalid_document: "invalid document",
  unsupported_node: "unsupported content",
  empty: "empty event",
  payload_too_large: "payload too large",
  rate_limited: "rate limited",
  invalid_signature: "invalid signature",
} as const satisfies Record<AppStreamFailureReason, string>;

export const appStreamFailureLabel = (reason: AppStreamFailureReason) =>
  FAILURE_REASON_LABELS[reason];

export const isAppStreamFailing = ({ lastEventAt, lastFailureAt }: AppStreamDeliveryTimes) =>
  lastFailureAt !== null && (lastEventAt === null || lastFailureAt > lastEventAt);
