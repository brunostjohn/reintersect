import type { Readable } from "node:stream";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "@/env";

export const s3Client = new S3Client({
  region: "auto",
  credentials: {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  },
  endpoint: env.R2_ENDPOINT,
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

  const response = await s3Client.send(command);

  return response;
};
