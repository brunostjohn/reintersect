import type { ChatCapableCircle } from "@reintersect/database/circleChat";
import type { TeamKind } from "@reintersect/database/generatedClient";
import type { AppReplyInstall } from "./types";
import { PrismaService } from "@reintersect/database";
import { connectedChatEnabled, isChatCapableCircle } from "@reintersect/database/circleChat";
import { Effect } from "effect";
import { circleChatEnabled } from "#circleChat/flag";

export interface AppChatSurfaceCircle extends ChatCapableCircle {
  readonly orgId: string;
  readonly kind: TeamKind;
}

interface AppChatSurfaceActiveOptions {
  readonly install: AppReplyInstall;
  readonly circle: AppChatSurfaceCircle;
}

export const appChatSurfaceActive = Effect.fn("appReplies.chatSurfaceActive")(function* ({
  install,
  circle,
}: AppChatSurfaceActiveOptions) {
  const db = yield* PrismaService;

  if (circle.kind !== "chat" || !isChatCapableCircle(circle)) return false;

  const installer = yield* db.appInstall.findUnique({
    where: { id: install.installId },
    select: { installedByMember: { select: { userId: true } } },
  });
  const userId = installer?.installedByMember?.userId ?? install.workspaceId;
  const isEnabled = (orgId: string) => circleChatEnabled({ orgId, userId });

  if (!(yield* isEnabled(circle.orgId))) return false;

  return yield* connectedChatEnabled({ circle, isEnabled });
});
