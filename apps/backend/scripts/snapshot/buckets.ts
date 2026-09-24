import { S3Client } from "@aws-sdk/client-s3";

const BUCKET_VARIABLES = [
  "R2_ENDPOINT",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "APOLLO_BUCKET_NAME",
  "APHRODITE_BUCKET_NAME",
];

export const missingBucketVariables = () => BUCKET_VARIABLES.filter((name) => !process.env[name]);

export const bucketClient = () => {
  const endpoint = process.env.R2_ENDPOINT;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const apollo = process.env.APOLLO_BUCKET_NAME;
  const aphrodite = process.env.APHRODITE_BUCKET_NAME;
  if (!(endpoint && accessKeyId && secretAccessKey && apollo && aphrodite)) return null;

  return {
    client: new S3Client({
      region: "auto",
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
    }),
    names: { apollo, aphrodite },
  };
};
