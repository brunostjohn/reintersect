import type { AppUpdateProperties } from "./types";
import { Schema } from "effect";
import { version } from "$app/environment";
import { analytics } from "$lib/analytics";

const PENDING_UPDATE_KEY = "reintersect:pending-app-update";
const PENDING_UPDATE_MAX_AGE_MS = 10 * 60_000;

const PendingUpdate = Schema.Struct({
  version: Schema.String,
  createdAt: Schema.Number,
  properties: Schema.Struct({
    trigger: Schema.Literal("click", "navigation", "hidden_tab", "zero_warning", "another_tab"),
    severity: Schema.Literal("soft", "blocking"),
    sw_waiting: Schema.Boolean,
    kit_updated: Schema.Boolean,
    zero_reason: Schema.optional(
      Schema.Literal("NewClientGroup", "VersionNotSupported", "SchemaVersionNotSupported"),
    ),
  }),
});

export const rememberPendingUpdate = (properties: AppUpdateProperties) => {
  try {
    sessionStorage.setItem(
      PENDING_UPDATE_KEY,
      JSON.stringify({ version, createdAt: Date.now(), properties }),
    );
  } catch {}
};

export const captureCompletedUpdate = () => {
  try {
    const serialized = sessionStorage.getItem(PENDING_UPDATE_KEY);
    sessionStorage.removeItem(PENDING_UPDATE_KEY);
    if (!serialized) return;

    const pending = Schema.decodeUnknownSync(Schema.parseJson(PendingUpdate))(serialized);
    const age = Date.now() - pending.createdAt;
    if (age < 0 || age > PENDING_UPDATE_MAX_AGE_MS) return;
    if (pending.version === version) return;

    analytics.capture("app_update_applied", pending.properties);
  } catch {}
};
