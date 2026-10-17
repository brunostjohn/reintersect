import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";

export const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

export const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

export const at = (minutes: number) => new Date(Date.UTC(2027, 0, 1, 0, minutes));

export interface SeedConversationOptions {
  memberId: string;
  lastMessageAt: Date;
  parentId?: string;
  archivedAt?: Date;
  deletedAt?: Date;
  ongoingStreamId?: string;
  hasError?: boolean;
  purpose?: "chat" | "execute";
}

export const seedConversation = Effect.fn("test.seedConversation")(function* ({
  memberId,
  lastMessageAt,
  parentId,
  archivedAt,
  deletedAt,
  ongoingStreamId,
  hasError,
  purpose,
}: SeedConversationOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId,
      organizationId: REINTERSECT_ORG_ID,
      parentId,
      archivedAt,
      deletedAt,
      purpose,
      title: `Conversation ${id}`,
      lastMessageAt,
      state: { create: { ongoingStreamId, hasError } },
    },
  });

  return id;
});

export interface GrantMemberShareOptions {
  conversationId: string;
  memberId: string;
  permission?: "read" | "readWrite";
}

export const grantMemberShare = Effect.fn("test.grantMemberShare")(function* ({
  conversationId,
  memberId,
  permission = "readWrite",
}: GrantMemberShareOptions) {
  const db = yield* PrismaService;

  yield* db.sharedMemberToMemberAgentConversation.create({
    data: {
      id: createId(),
      conversationId,
      memberId,
      permission,
      grantedById: BRUNO_MEMBER_ID,
    },
  });
});

export interface SeedCodingCommandOptions {
  conversationId: string;
  personalEnvironmentIncluded?: boolean;
  interactive?: boolean;
}

export const seedCodingCommand = Effect.fn("test.seedCodingCommand")(function* ({
  conversationId,
  personalEnvironmentIncluded = false,
  interactive = true,
}: SeedCodingCommandOptions) {
  const db = yield* PrismaService;
  const id = createId();

  const sandbox = yield* db.memberAgentConversationCodingSandbox.upsert({
    where: { conversationId },
    create: {
      conversationId,
      vercelSandboxName: `sandbox-${conversationId}`,
      state: "Running",
      lastTurnAt: at(0),
      expiresAt: at(60),
    },
    update: {},
  });

  yield* db.memberAgentConversationCodingCommand.create({
    data: {
      id,
      sandboxId: sandbox.id,
      personalEnvironmentIncluded,
      interactive,
      vercelSessionId: `session-${id}`,
      vercelCommandId: `command-${id}`,
      command: "python3",
      cwd: "/reintersect/sandbox",
      mode: "Background",
      state: "Running",
      startedAt: at(1),
    },
  });

  return id;
});
