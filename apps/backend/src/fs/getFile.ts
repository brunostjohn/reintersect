import { getSignedUrl } from "@aws-sdk/cloudfront-signer";
import { startSpan } from "@sentry/node";
import { base64decode } from "nodejs-base64";
import { getResourceValue } from "@/utils";

export interface GetFileOptions<K> {
  key?: K;
  cdn?: string;
  expireIn?: number;
}

export const getFile = <K extends string | undefined | null>({
  key,
  cdn = "apollo",
  expireIn = 60 * 60 * 24 * 30,
}: GetFileOptions<K>): K extends string ? string : undefined =>
  startSpan({ op: "cloudfront.sign", name: "getFile" }, (span) => {
    if (!key) return undefined;

    const cdnUrl =
      process.env.APP_STAGE === "production"
        ? `https://${cdn}.cdn.reintersect.com/`
        : `https://${process.env.APP_STAGE}.${cdn}.cdn-internal.corp.reintersect.com/`;
    const url = `${cdnUrl}${key}`;
    if (key.startsWith(cdnUrl)) return key;
    if (cdn === "apollo") return url;

    const signedUrl = getSignedUrl({
      keyPairId: getResourceValue("CLOUDFRONT_KEYPAIR_ID"),
      privateKey: base64decode(getResourceValue("CLOUDFRONT_PRIVATE_KEY_BASE64_ENCODED")),
      dateLessThan: new Date(Date.now() + expireIn * 1000).toISOString(),
      url,
    });

    span.setAttribute("cloudfront.signed_url", signedUrl);

    return signedUrl;
  }) as K extends string ? string : undefined;
