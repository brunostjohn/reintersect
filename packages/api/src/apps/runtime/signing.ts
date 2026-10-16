import type { ReintersectAppDispatchSignedRequest } from "./types";

export const REINTERSECT_APP_DISPATCH_ID_HEADER = "webhook-id";
export const REINTERSECT_APP_DISPATCH_TIMESTAMP_HEADER = "webhook-timestamp";
export const REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER = "reintersect-dispatch";
export const REINTERSECT_APP_DISPATCH_TARGET_HEADER = "reintersect-dispatch-target";
export const REINTERSECT_APP_INSTALL_REQUEST_HEADER = "reintersect-install-request";
export const REINTERSECT_APP_FORWARDED_APP_HEADER = "reintersect-app";
export const REINTERSECT_APP_FORWARDED_INSTALL_HEADER = "reintersect-install";
export const REINTERSECT_APP_FORWARDED_VERSION_HEADER = "reintersect-version";
export const REINTERSECT_APP_INGRESS_HEADER = "reintersect-ingress";

export const reintersectAppDispatchCanonicalString = (
  request: ReintersectAppDispatchSignedRequest,
) =>
  [
    request.method.toUpperCase(),
    request.path,
    request.webhookId,
    request.timestamp,
    request.target,
  ].join("\n");
