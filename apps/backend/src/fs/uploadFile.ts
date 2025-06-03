import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import type { Readable } from "stream";
import { env } from "@/env";

export const s3Client = new S3Client({
  region: "eu-west-1",
  credentials: {
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
  },
});

export interface UploadFileOptions {
  key: string;
  file: string | Uint8Array | Buffer | Readable | ArrayBuffer;
  bucket?: FileBucket;
}

export type FileBucket = keyof typeof bucketTranslate;

const bucketTranslate = {
  apollo: "reintersect-apollo-production",
  aphrodite: "reintersect-aphrodite-production",
};

export const uploadFile = async ({ key, file, bucket = "apollo" }: UploadFileOptions) => {
  const fileBuffer = file instanceof ArrayBuffer ? Buffer.from(file) : file;
  const command = new PutObjectCommand({
    Bucket: bucketTranslate[bucket],
    Key: key,
    Body: fileBuffer,
  });

  const response = await s3Client.send(command);

  return response;
};
