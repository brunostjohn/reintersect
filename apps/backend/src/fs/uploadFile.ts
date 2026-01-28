import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import type { Readable } from "stream";
import { env } from "../env";
import { dev } from "@/dev";

export const s3Client = new S3Client({
  region: "eu-west-1",
  credentials:
    process.env.IN_PLAYWRIGHT || dev
      ? {
          accessKeyId: env.AWS_ACCESS_KEY_ID,
          secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
        }
      : undefined,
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
