import type { TryAppPreviewFailureReason } from "@reintersect/database/agentTranscript";
import type { AppBuilderUser, AppVersionRequest, TryTarget } from "./types";
import { PrismaService } from "@reintersect/database";
import { deployedInConversation, LIVE_APP_INSTALL_STATUSES } from "@reintersect/effect/services";
import { Effect, Either, Option } from "effect";
import { loadOwnedVersion } from "./versions";

export interface LoadTryTargetOptions extends AppVersionRequest {
  readonly user: AppBuilderUser;
  readonly conversationId: string;
}

export type TryTargetLookup = Either.Either<TryTarget, TryAppPreviewFailureReason>;

const refused = (reason: TryAppPreviewFailureReason): TryTargetLookup => Either.left(reason);

export const loadTryTarget = Effect.fn("ai.appBuilder.tryTarget")(function* ({
  user,
  conversationId,
  appId,
  versionId,
}: LoadTryTargetOptions) {
  const db = yield* PrismaService;

  const owned = yield* loadOwnedVersion({ user, appId, versionId });

  if (Option.isNone(owned)) return refused("not-found");
  if (owned.value.status !== "Preview") return refused("not-preview");
  if (!(yield* deployedInConversation({ conversationId, versionId }))) {
    return refused("not-this-conversation");
  }

  const install = yield* db.appInstall.findFirst({
    where: {
      appId,
      organizationId: user.orgId,
      kind: "DevMember",
      memberId: user.memberId,
      status: { in: [...LIVE_APP_INSTALL_STATUSES] },
    },
    select: { id: true, versionId: true },
  });

  if (install === null || install.versionId !== versionId) return refused("not-installed");

  const target: TryTargetLookup = Either.right({
    appId,
    appName: owned.value.app.name,
    versionId,
    versionNumber: owned.value.number,
    installId: install.id,
    manifest: owned.value.manifest,
  });

  return target;
});
