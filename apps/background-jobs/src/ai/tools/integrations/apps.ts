import type { AgentApp, IntegrationTurnUser } from "./types";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { LIVE_APP_INSTALL_STATUSES } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";

export const loadAgentApps = Effect.fn("ai.integrations.loadApps")(function* (
  user: IntegrationTurnUser,
) {
  const db = yield* PrismaService;

  const installs = yield* db.appInstall.findMany({
    where: {
      organizationId: user.orgId,
      status: { in: [...LIVE_APP_INSTALL_STATUSES] },
      app: { archivedAt: null, system: false },
      OR: [{ kind: "Workspace" }, { kind: "DevMember", memberId: user.memberId }],
    },
    orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      appId: true,
      kind: true,
      app: { select: { slug: true, name: true } },
      version: { select: { manifest: true } },
    },
  });

  return Array.filterMap(installs, ({ id, appId, kind, app, version }) =>
    Option.map(
      Schema.decodeUnknownOption(ReintersectAppManifestSchema)(version.manifest),
      ({ blocks }): AgentApp => ({
        installId: id,
        appId,
        slug: app.slug,
        name: app.name,
        trusted: kind === "Workspace",
        blocks,
      }),
    ),
  );
});
