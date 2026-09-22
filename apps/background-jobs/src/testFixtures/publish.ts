import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser, S3Service } from "@reintersect/effect/services";
import { Effect, Layer, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";

export interface PublishFixtureOptions {
  readonly assistantMessageId?: string;
  readonly prisma?: Readonly<Record<string, unknown>>;
  readonly s3?: Readonly<Record<string, unknown>>;
}

export const publishFixture = ({
  assistantMessageId = "message",
  prisma = {},
  s3 = {},
}: PublishFixtureOptions = {}) => {
  const uploaded: Array<{ key: string; file: Uint8Array }> = [];
  const events: Array<{ name: string; properties: unknown }> = [];
  const attachments: Array<{ data: Record<string, unknown> }> = [];
  const replyMessageId = Ref.unsafeMake(assistantMessageId);
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, { userId: "user", orgId: "org", memberId: "member" }),
    Layer.succeed(CodingConversationContext, {
      conversationId: "conversation",
      assistantMessageId: replyMessageId,
    }),
    Layer.succeed(PrismaService, {
      ...prisma,
      memberAgentConversationAttachment: {
        findMany: () => Effect.succeed([]),
        create: (args: { data: Record<string, unknown> }) =>
          Effect.sync(() => {
            attachments.push(args);
          }),
      },
      fileUpload: { create: () => Effect.void },
      $transaction: (effect: Effect.Effect<unknown>) => effect,
    } as unknown as PrismaService),
    Layer.succeed(S3Service, {
      agentAttachmentsBucket: "test-attachments",
      uploadAgentAttachment: (input: { key: string; file: Uint8Array }) =>
        Effect.sync(() => {
          uploaded.push(input);
        }),
      deleteAgentAttachment: () => Effect.void,
      ...s3,
    } as unknown as S3Service),
    Layer.succeed(AnalyticsService, {
      sessionFromCtx: () => ({
        capture: (name: string, properties: unknown) =>
          Effect.sync(() => {
            events.push({ name, properties });
          }),
      }),
    } as unknown as AnalyticsService),
  );

  return { attachments, events, layer, replyMessageId, uploaded };
};
