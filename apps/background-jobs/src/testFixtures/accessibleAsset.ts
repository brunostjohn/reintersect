import { PrismaService } from "@reintersect/database";
import { CurrentUser, S3Service } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";

export interface AccessibleAssetRow {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly memberId: string;
}

export interface AccessibleAssetLayerOptions {
  readonly files: ReadonlyArray<AccessibleAssetRow>;
  readonly bytes?: Uint8Array;
  readonly sharedWithCaller?: boolean;
}

export const ASSET_CALLER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

export const accessibleAssetLayer = ({
  files,
  bytes = new Uint8Array([1, 2, 3]),
  sharedWithCaller = false,
}: AccessibleAssetLayerOptions) => {
  const reads: Array<string> = [];
  const chatAttachment = (id: string) => {
    const file = files.find((candidate) => candidate.id === id);

    return file === undefined
      ? null
      : {
          ...file,
          bucket: "agent-attachments",
          objectUrl: `org-1/agent-attachments/${file.id}`,
          status: "Uploaded",
          uploadLocation: null,
          locationId: "message-1",
          agentConversationId: "conversation-1",
          agentConversationAttachment: { id: `attachment-${file.id}` },
        };
  };
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, ASSET_CALLER),
    Layer.succeed(PrismaService, {
      fileUpload: {
        findUnique: ({ where }: { readonly where: { readonly id: string } }) =>
          Effect.succeed(chatAttachment(where.id)),
      },
      member: {
        findUnique: () => Effect.succeed({ organizationId: "org-1", userId: "user-1" }),
      },
      memberAgentConversationAttachment: {
        findFirst: () => Effect.succeed(sharedWithCaller ? { id: "attachment-shared" } : null),
      },
    } as never),
    Layer.succeed(S3Service, {
      agentAttachmentsBucket: "agent-attachments",
      readAgentAttachment: (objectUrl: string) =>
        Effect.sync(() => {
          reads.push(objectUrl);

          return bytes;
        }),
    } as never),
  );

  return { layer, reads };
};
