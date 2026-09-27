import type { FileUploadPartKind } from "@reintersect/database";
import type { AccessibleAsset } from "#assets/accessibleAsset";
import { PrismaService } from "@reintersect/database";
import { CurrentUser, S3Service } from "@reintersect/effect/services";
import { Array, Effect, Layer, Order, pipe } from "effect";

export interface AccessibleAssetPartRow {
  readonly kind: FileUploadPartKind;
  readonly index: number;
  readonly label: string;
  readonly text: string;
  readonly figureHeavy?: boolean;
  readonly ocr?: boolean;
  readonly meta?: unknown;
}

export interface AccessibleAssetRow {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly memberId: string;
  readonly pageCount?: number | null;
  readonly renderedPageCount?: number;
  readonly summaryText?: string;
  readonly summaryShort?: string;
  readonly parts?: ReadonlyArray<AccessibleAssetPartRow>;
  readonly videoAsset?: AccessibleAsset["videoAsset"];
}

export interface AccessibleAssetCueRow {
  readonly fileUploadId: string;
  readonly seq: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

interface CueQuery {
  readonly where: {
    readonly fileUploadId: string;
    readonly startMs: { readonly lt: number };
    readonly endMs: { readonly gt: number };
  };
}

export interface AccessibleAssetLayerOptions {
  readonly files: ReadonlyArray<AccessibleAssetRow>;
  readonly bytes?: Uint8Array;
  readonly sharedWithCaller?: boolean;
  readonly cues?: ReadonlyArray<AccessibleAssetCueRow>;
}

interface PartWhere {
  readonly fileUploadId: string;
  readonly figureHeavy?: boolean;
  readonly index?: {
    readonly in?: ReadonlyArray<number>;
    readonly gte?: number;
    readonly lte?: number;
  };
  readonly text?: { readonly contains: string };
}

interface PartQuery {
  readonly where: PartWhere;
  readonly take?: number;
}

export const ASSET_CALLER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const partRow = (part: AccessibleAssetPartRow) => ({
  ...part,
  charCount: part.text.length,
  figureHeavy: part.figureHeavy ?? false,
  ocr: part.ocr ?? false,
  meta: part.meta ?? null,
});

const matchesPart = (where: PartWhere) => (part: AccessibleAssetPartRow) =>
  (where.figureHeavy === undefined || (part.figureHeavy ?? false) === where.figureHeavy) &&
  (where.index?.in === undefined || where.index.in.includes(part.index)) &&
  (where.index?.gte === undefined || part.index >= where.index.gte) &&
  (where.index?.lte === undefined || part.index <= where.index.lte) &&
  (where.text === undefined || part.text.toLowerCase().includes(where.text.contains.toLowerCase()));

export const accessibleAssetLayer = ({
  files,
  bytes = new Uint8Array([1, 2, 3]),
  sharedWithCaller = false,
  cues = [],
}: AccessibleAssetLayerOptions) => {
  const reads: Array<string> = [];
  const findFile = (id: string) => files.find((candidate) => candidate.id === id);
  const chatAttachment = (id: string) => {
    const file = findFile(id);

    return file === undefined
      ? null
      : {
          videoAsset: null,
          ...file,
          bucket: "agent-attachments",
          objectUrl: `org-1/agent-attachments/${file.id}`,
          status: "Uploaded",
          uploadLocation: null,
          locationId: "message-1",
          agentConversationId: "conversation-1",
          agentConversationAttachment: { id: `attachment-${file.id}` },
          member: { organizationId: ASSET_CALLER.orgId },
          pageCount: file.pageCount ?? null,
          renderedPageCount: file.renderedPageCount ?? 0,
          derivative: {
            summaryText: file.summaryText ?? "",
            summaryShort: file.summaryShort ?? "",
          },
          parts: Array.map(file.parts ?? [], partRow),
        };
  };
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, ASSET_CALLER),
    Layer.succeed(PrismaService, {
      fileUpload: {
        findUnique: ({ where }: { readonly where: { readonly id: string } }) =>
          Effect.succeed(chatAttachment(where.id)),
      },
      fileUploadPart: {
        findMany: ({ take, where }: PartQuery) =>
          Effect.succeed(
            pipe(
              findFile(where.fileUploadId)?.parts ?? [],
              Array.filter(matchesPart(where)),
              Array.take(take ?? Number.MAX_SAFE_INTEGER),
              Array.map(partRow),
            ),
          ),
      },
      member: {
        findUnique: () => Effect.succeed({ organizationId: "org-1", userId: "user-1" }),
      },
      videoAssetTranscriptCue: {
        findMany: ({ where }: CueQuery) =>
          Effect.succeed(
            pipe(
              cues,
              Array.filter(
                (cue) =>
                  cue.fileUploadId === where.fileUploadId &&
                  cue.startMs < where.startMs.lt &&
                  cue.endMs > where.endMs.gt,
              ),
              Array.sort(Order.mapInput(Order.number, (cue: AccessibleAssetCueRow) => cue.seq)),
              Array.map(({ startMs, endMs, text }) => ({ startMs, endMs, text })),
            ),
          ),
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
