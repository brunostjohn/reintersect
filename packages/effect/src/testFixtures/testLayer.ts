import { Layer } from "effect";
import { AiObservabilityTestLayer } from "#testFixtures/aiObservability";
import { AnalyticsTestLayer } from "#testFixtures/analytics";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";
import { AttioTestLayer } from "#testFixtures/attio";
import { ExpoTestLayer } from "#testFixtures/expo";
import { LoopsTestLayer } from "#testFixtures/loops";
import { MeilisearchTestLayer } from "#testFixtures/meilisearch";
import { MuxTestLayer } from "#testFixtures/mux";
import { RecentActivityTestLayer } from "#testFixtures/recentActivity";
import { RedisTestLayer } from "#testFixtures/redis";
import { ResendTestLayer } from "#testFixtures/resend";
import { S3TestLayer } from "#testFixtures/s3";
import { StripeTestLayer } from "#testFixtures/stripe";
import { UserModelCredentialsTestLayer } from "#testFixtures/userModelCredentials";
import { WebPushTestLayer } from "#testFixtures/webPush";

export const TestLayer = Layer.mergeAll(
  AiObservabilityTestLayer,
  AnalyticsTestLayer,
  AppSecretsEncryptionTestLayer,
  AttioTestLayer,
  ExpoTestLayer,
  LoopsTestLayer,
  MeilisearchTestLayer,
  MuxTestLayer,
  RecentActivityTestLayer,
  RedisTestLayer,
  ResendTestLayer,
  S3TestLayer,
  StripeTestLayer,
  UserModelCredentialsTestLayer,
  WebPushTestLayer,
);
