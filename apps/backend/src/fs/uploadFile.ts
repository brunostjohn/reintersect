import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import type { Readable } from "stream";
import { env } from "../env";
import { dev } from "@/dev";

export const s3ClientAphrodite = new S3Client({
  region: "auto",
  credentials:
    process.env.IN_PLAYWRIGHT || dev
      ? {
          accessKeyId: env.APHRODITE_AWS_ACCESS_KEY_ID,
          secretAccessKey: env.APHRODITE_AWS_SECRET_ACCESS_KEY,
        }
      : undefined,
  endpoint: env.APHRODITE_S3_ENDPOINT,
});

export const s3ClientApollo = new S3Client({
  region: "auto",
  credentials:
    process.env.IN_PLAYWRIGHT || dev
      ? {
          accessKeyId: env.APOLLO_AWS_ACCESS_KEY_ID,
          secretAccessKey: env.APOLLO_AWS_SECRET_ACCESS_KEY,
        }
      : undefined,
  endpoint: env.APOLLO_S3_ENDPOINT,
});

export interface UploadFileOptions {
  key: string;
  file: string | Uint8Array | Buffer | Readable | ArrayBuffer;
  bucket?: FileBucket;
}

export type FileBucket = "apollo" | "aphrodite";

export const uploadFile = async ({ key, file, bucket = "apollo" }: UploadFileOptions) => {
  const bucketTranslate = {
    apollo: env.APOLLO_BUCKET_NAME,
    aphrodite: env.APHRODITE_BUCKET_NAME,
  };

  const fileBuffer = file instanceof ArrayBuffer ? Buffer.from(file) : file;
  const command = new PutObjectCommand({
    Bucket: bucketTranslate[bucket],
    Key: key,
    Body: fileBuffer,
  });

  const response =
    bucket === "aphrodite"
      ? await s3ClientAphrodite.send(command)
      : await s3ClientApollo.send(command);

  return response;
};
