import { Layer } from "effect";
import { AnalyticsTestLayer } from "@/testFixtures/analytics";
import { ExpoTestLayer } from "@/testFixtures/expo";
import { MeilisearchTestLayer } from "@/testFixtures/meilisearch";
import { RedisTestLayer } from "@/testFixtures/redis";
import { ResendTestLayer } from "@/testFixtures/resend";
import { S3TestLayer } from "@/testFixtures/s3";
import { StripeTestLayer } from "@/testFixtures/stripe";

export const TestLayer = Layer.mergeAll(
  AnalyticsTestLayer,
  ExpoTestLayer,
  MeilisearchTestLayer,
  RedisTestLayer,
  ResendTestLayer,
  S3TestLayer,
  StripeTestLayer,
);
