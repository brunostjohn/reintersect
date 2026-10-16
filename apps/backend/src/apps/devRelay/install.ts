import type { LoadAppDevRelayInstallOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { LIVE_APP_INSTALL_STATUSES } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export const loadAppDevRelayInstall = Effect.fn("apps.devRelay.loadInstall")(function* ({
  developer,
  devInstallId,
}: LoadAppDevRelayInstallOptions) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall.findFirst({
    where: {
      id: devInstallId,
      kind: "DevMember",
      memberId: developer.memberId,
      organizationId: developer.workspaceId,
      revokedAt: null,
      status: { in: [...LIVE_APP_INSTALL_STATUSES] },
      app: { archivedAt: null },
    },
    select: { id: true, appId: true, version: { select: { manifestHash: true } } },
  });

  return Option.map(Option.fromNullable(install), ({ id, appId, version }) => ({
    id,
    appId,
    manifestHash: version.manifestHash,
  }));
});
