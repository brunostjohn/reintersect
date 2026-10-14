import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";

const HOUR_MS = Duration.toMillis(Duration.hours(1));
const DAY_MS = Duration.toMillis(Duration.days(1));

export const inviteExpiryLabel = (expiresAt: number, now: number) => {
  const remaining = expiresAt - now;

  if (remaining <= 0) return m.common_status_expired();
  if (remaining < DAY_MS) {
    return m.settings_workspace_invite_row_expires_hours({ count: Math.ceil(remaining / HOUR_MS) });
  }

  return m.settings_workspace_invite_row_expires_days({ count: Math.ceil(remaining / DAY_MS) });
};
