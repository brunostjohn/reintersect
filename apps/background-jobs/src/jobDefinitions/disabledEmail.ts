import { Schema } from "effect";
import { AppDeliveriesDisabledReason } from "#apps/delivery/types";
import { defineJob } from "#lib/jobs/defineJob";

export const SendAppDeliveriesDisabledEmailDefinition = defineJob({
  id: "send-app-deliveries-disabled-email",
  payload: Schema.Struct({ installId: Schema.String, reason: AppDeliveriesDisabledReason }),
});
