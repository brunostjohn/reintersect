import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { startSpan } from "@sentry/node";
import { env } from "#env";
import { s3Client } from "#fs/uploadFile";

export interface GetFileOptions<K> {
  key?: K;
  cdn?: string;
  expireIn?: number;
}

export const getFile = async <K extends string | undefined | null>({
  key,
  cdn = "apollo",
  expireIn = 60 * 60 * 24 * 6,
}: GetFileOptions<K>) =>
  startSpan(
    { op: "cloudfront.sign", name: "getFile" },
    async (span): Promise<K extends string ? string : undefined> => {
      if (!key) return undefined as K extends string ? string : undefined;

      const cdnUrl =
        process.env.APP_STAGE === "production"
          ? `https://${cdn}.cdn.reintersect.com/`
          : `https://${process.env.APP_STAGE}.${cdn}.cdn-internal.corp.reintersect.com/`;
      const url = `${cdnUrl}${key}`;
      if (key.startsWith(cdnUrl)) return key as unknown as K extends string ? string : undefined;
      if (cdn === "apollo") return url as K extends string ? string : undefined;

      const signedUrl = await getSignedUrl(
        s3Client,
        new GetObjectCommand({ Bucket: env.APHRODITE_BUCKET_NAME, Key: key }),
        {
          expiresIn: expireIn,
        },
      );

      span.setAttribute("cdn.name", cdn);
      span.setAttribute("url.expires_in_seconds", expireIn);

      return signedUrl as K extends string ? string : undefined;
    },
  );
