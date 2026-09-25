import type { AppStreamFailureReason } from "@reintersect/database/zero";
import type { AppStreamSettingsRowData } from "./types";
import { m } from "@reintersect/copy/messages";

type AppStreamDeliveryTimes = Pick<AppStreamSettingsRowData, "lastEventAt" | "lastFailureAt">;

const FAILURE_REASON_LABELS = {
  invalid_json: m.settings_circle_apps_failure_invalid_json(),
  unsupported_content_type: m.settings_circle_apps_failure_unsupported_content_type(),
  unrecognized_payload: m.settings_circle_apps_failure_unrecognized_payload(),
  invalid_document: m.settings_circle_apps_failure_invalid_document(),
  unsupported_node: m.settings_circle_apps_failure_unsupported_node(),
  empty: m.settings_circle_apps_failure_empty(),
  payload_too_large: m.settings_circle_apps_failure_payload_too_large(),
  rate_limited: m.settings_circle_apps_failure_rate_limited(),
  invalid_signature: m.settings_circle_apps_failure_invalid_signature(),
} as const satisfies Record<AppStreamFailureReason, string>;

export const appStreamFailureLabel = (reason: AppStreamFailureReason) =>
  FAILURE_REASON_LABELS[reason];

export const isAppStreamFailing = ({ lastEventAt, lastFailureAt }: AppStreamDeliveryTimes) =>
  lastFailureAt !== null && (lastEventAt === null || lastFailureAt > lastEventAt);
