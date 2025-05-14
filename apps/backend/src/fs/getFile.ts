import { getSignedUrl } from "@aws-sdk/cloudfront-signer";
import { env } from "@/env";

export interface GetFileOptions {
  key: string;
  cdn?: string;
  expireIn?: number;
}

export const getFile = ({ key, cdn = "apollo", expireIn = 60 * 60 * 24 * 30 }: GetFileOptions) => {
  const url = `https://${cdn}.cdn.reintersect.com/${key}`;
  if (cdn === "apollo") return url;
  const signedUrl = getSignedUrl({
    keyPairId: env.CLOUDFRONT_KEYPAIR_ID,
    privateKey: env.AWS_SIGN_KEY,
    dateLessThan: new Date(Date.now() + expireIn * 1000).toISOString(),
    url,
  });

  return signedUrl;
};
