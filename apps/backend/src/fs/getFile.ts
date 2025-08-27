import { getSignedUrl } from "@aws-sdk/cloudfront-signer";
import { env } from "@/env";
import { startSpan } from "@sentry/node";

export interface GetFileOptions<K> {
  key?: K;
  cdn?: string;
  expireIn?: number;
}

export const getFile = <K extends string | undefined>({
  key,
  cdn = "apollo",
  expireIn = 60 * 60 * 24 * 30,
}: GetFileOptions<K>): K extends string ? string : null | undefined =>
  startSpan({ op: "cloudfront.sign", name: "getFile" }, (span) => {
    if (!key) return undefined;

    const cdnUrl = `https://${cdn}.cdn.reintersect.com/`;
    const url = `${cdnUrl}${key}`;
    if (key.startsWith(cdnUrl)) return key;
    if (cdn === "apollo") return url;

    const signedUrl = getSignedUrl({
      keyPairId: env.CLOUDFRONT_KEYPAIR_ID,
      privateKey: env.AWS_SIGN_KEY,
      dateLessThan: new Date(Date.now() + expireIn * 1000).toISOString(),
      url,
    });

    span.setAttribute("cloudfront.signed_url", signedUrl);

    return signedUrl;
  }) as K extends string ? string : null | undefined;
