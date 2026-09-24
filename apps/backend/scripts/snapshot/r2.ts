import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

export interface SnapshotUploadOptions {
  readonly key: string;
  readonly body: Uint8Array;
}

const requireEnvironment = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required to reach the snapshot bucket`);

  return value;
};

export const bucketName = () => requireEnvironment("SNAPSHOT_R2_BUCKET_NAME");

const cached: { client?: S3Client } = {};

const client = () => {
  cached.client ??= new S3Client({
    region: "auto",
    endpoint: requireEnvironment("SNAPSHOT_R2_ENDPOINT"),
    credentials: {
      accessKeyId: requireEnvironment("SNAPSHOT_R2_ACCESS_KEY_ID"),
      secretAccessKey: requireEnvironment("SNAPSHOT_R2_SECRET_ACCESS_KEY"),
    },
  });

  return cached.client;
};

const listKeys = async (prefix: string, token?: string): Promise<ReadonlyArray<string>> => {
  const page = await client().send(
    new ListObjectsV2Command({
      Bucket: bucketName(),
      Prefix: prefix,
      ContinuationToken: token,
    }),
  );
  const keys = (page.Contents ?? []).flatMap((object) => (object.Key ? [object.Key] : []));

  if (!(page.IsTruncated && page.NextContinuationToken)) return keys;

  return [...keys, ...(await listKeys(prefix, page.NextContinuationToken))];
};

export const headBucket = async () => {
  await client().send(new HeadBucketCommand({ Bucket: bucketName() }));
};

export const upload = async ({ key, body }: SnapshotUploadOptions) => {
  await client().send(new PutObjectCommand({ Bucket: bucketName(), Key: key, Body: body }));
};

export const download = async (name: string, targetDir: string) => {
  const keys = await listKeys(`${name}/`);
  if (keys.length === 0) throw new Error(`No snapshot named ${name} in ${bucketName()}`);

  const files: string[] = [];

  for (const key of keys) {
    const target = join(targetDir, key.slice(name.length + 1));
    const object = await client().send(new GetObjectCommand({ Bucket: bucketName(), Key: key }));
    if (!object.Body) throw new Error(`Snapshot object ${key} has no body`);

    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, await object.Body.transformToByteArray());
    files.push(target);
  }

  return files;
};
