import { ConfigProvider } from "effect";

export const MockConfigProvider = ConfigProvider.fromMap(
  new Map([
    ["APHRODITE_BUCKET_NAME", "aphrodite-bucket-name"],
    ["APOLLO_BUCKET_NAME", "apollo-bucket-name"],
    ["APP_STAGE", "dev"],
  ]),
);
