import { Layer } from "effect";
import { ExpoTestLayer } from "@/testFixtures/expo";
import { MeilisearchTestLayer } from "@/testFixtures/meilisearch";
import { PosthogTestLayer } from "@/testFixtures/posthog";
import { RedisTestLayer } from "@/testFixtures/redis";
import { ResendTestLayer } from "@/testFixtures/resend";
import { S3TestLayer } from "@/testFixtures/s3";
import { StripeTestLayer } from "@/testFixtures/stripe";

export const TestLayer = Layer.mergeAll(
  ExpoTestLayer,
  MeilisearchTestLayer,
  PosthogTestLayer,
  RedisTestLayer,
  ResendTestLayer,
  S3TestLayer,
  StripeTestLayer,
);
