import type { AppBuilderUser, AppVersionRequest } from "./types";
import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";

export const playgroundUrl = (appId: string, versionId: string) =>
  `${appUrl}/dev/${appId}?version=${versionId}`;

export const environmentUrl = (appId: string) =>
  `${appUrl}/settings/developer/apps/${appId}/environment`;

export const publishReviewUrl = (requestId: string) =>
  `${appUrl}/apps/install?publish=${requestId}`;

export interface LoadOwnedVersionOptions extends AppVersionRequest {
  readonly user: AppBuilderUser;
}

export const loadOwnedVersion = Effect.fn("ai.appBuilder.loadOwnedVersion")(function* ({
  user,
  appId,
  versionId,
}: LoadOwnedVersionOptions) {
  const db = yield* PrismaService;

  const version = yield* db.appVersion.findFirst({
    where: {
      id: versionId,
      appId,
      app: { organizationId: user.orgId, ownerMemberId: user.memberId, archivedAt: null },
    },
    select: {
      id: true,
      number: true,
      status: true,
      manifest: true,
      manifestHash: true,
      bundleSha: true,
      app: { select: { id: true, name: true, hosting: true, organizationId: true } },
    },
  });

  return Option.fromNullable(version);
});
