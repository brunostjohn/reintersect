import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AddJobError, BackgroundJobs } from "@reintersect/background-jobs";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import {
  AGENT_ATTACHMENT_URL_EXPIRY_SECONDS,
  Drizzle,
  RedisClientService,
  S3Service,
} from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { type Context, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { Paid } from "#middleware/paid/definition";
import { AgentAttachments } from "#services/agentAttachments";
import { BetterAuth } from "#services/betterAuth";

vi.mock("#db", () => ({
  createRedis: () => ({}),
  drizzle: {},
  getRedisClient: () => ({}),
  prisma: {},
  redis: {},
}));

vi.mock("#services/betterAuth", async () => {
  const effect = await import("effect");

  class BetterAuthTestTag extends effect.Context.Tag("BetterAuthTestTag")<
    BetterAuthTestTag,
    unknown
  >() {}

  return { BetterAuth: BetterAuthTestTag };
});

const ORG_ID = "org_1";
const CONVERSATION_ID = "conversation_1";
const USER_MESSAGE_ID = "message_1";

interface FileRow {
  id: string;
  memberId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  objectUrl: string;
  status: string;
  locationId: string | null;
  agentAttachmentSource: string | null;
  agentConversationId: string | null;
  attached: boolean;
  member: { organizationId: string };
  width: number | null;
  imageAnimated: boolean | null;
  transformStatus: string | null;
  transformRevision: number;
}

interface PresignedFile {
  key: string;
  cdn: string;
  fileName: string;
  expireIn: number;
}

interface ConversationRow {
  organizationId: string;
  memberId: string;
  deletedAt: Date | null;
  parentId: string | null;
}

interface AttachmentRow {
  fileUploadId: string;
  userMessageId: string | null;
  conversationId: string;
}

interface UserMessageRow {
  conversationId: string;
  authorId: string;
}

interface QueuedMessageRow {
  conversationId: string;
  kind: string;
  status: string;
  attachmentIds: string[];
}

interface World {
  conversations: Map<string, ConversationRow>;
  accessibleConversationIds: Set<string>;
  participantMemberIds: Set<string>;
  userMessages: Map<string, UserMessageRow>;
  files: FileRow[];
  attachments: AttachmentRow[];
  queuedMessages: QueuedMessageRow[];
  copies: string[];
  signed: string[];
  presigned: PresignedFile[];
}

const actorFor = (memberId: string) =>
  new Paid({
    paid: true,
    org: { id: ORG_ID, name: "Reintersect" },
    member: {
      id: memberId,
      role: "member",
      userId: `user_${memberId}`,
      organizationId: ORG_ID,
      createdAt: new Date(0),
    },
    session: { userId: `user_${memberId}`, activeOrganizationId: ORG_ID },
    user: { id: `user_${memberId}`, email: `${memberId}@example.com` },
  });

const imageFile = (overrides: Partial<FileRow> = {}): FileRow => ({
  id: "file_1",
  memberId: "member_owner",
  fileName: "photo.png",
  mimeType: "image/png",
  fileSize: 1024,
  objectUrl: `unfinished/${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
  status: "Uploaded",
  locationId: USER_MESSAGE_ID,
  agentAttachmentSource: "Picker",
  agentConversationId: CONVERSATION_ID,
  attached: false,
  member: { organizationId: ORG_ID },
  width: null,
  imageAnimated: null,
  transformStatus: null,
  transformRevision: 0,
  ...overrides,
});

const makeWorld = (overrides: Partial<World> = {}): World => ({
  conversations: new Map([
    [
      CONVERSATION_ID,
      { organizationId: ORG_ID, memberId: "member_owner", deletedAt: null, parentId: null },
    ],
  ]),
  accessibleConversationIds: new Set([CONVERSATION_ID]),
  participantMemberIds: new Set<string>(),
  userMessages: new Map<string, UserMessageRow>(),
  files: [],
  attachments: [],
  queuedMessages: [],
  copies: [],
  signed: [],
  presigned: [],
  ...overrides,
});

interface QueuedMessageWhere {
  conversationId: string;
  kind: string;
  status: { in: string[] };
}

interface FileUploadWhere {
  memberId?: string;
  id?: { in?: string[]; notIn?: string[] };
  status?: { in: string[] };
  agentConversationAttachment?: { is: null };
  OR?: readonly { objectUrl: { startsWith: string } }[];
}

const matchesFileWhere = (row: FileRow, where: FileUploadWhere) => {
  if (where.memberId !== undefined && row.memberId !== where.memberId) return false;
  if (where.id?.in !== undefined && !where.id.in.includes(row.id)) return false;
  if (where.id?.notIn?.includes(row.id) === true) return false;
  if (where.status !== undefined && !where.status.in.includes(row.status)) return false;
  if (where.agentConversationAttachment !== undefined && row.attached) return false;

  return (
    where.OR === undefined ||
    where.OR.some((clause) => row.objectUrl.startsWith(clause.objectUrl.startsWith))
  );
};

const prismaStub = (world: World) =>
  Layer.succeed(PrismaService, {
    memberAgentConversation: {
      findUnique: ({ where }: { where: { id: string } }) =>
        Effect.succeed(world.conversations.get(where.id) ?? null),
      findFirst: ({ where }: { where: { id: string } }) =>
        Effect.succeed(world.accessibleConversationIds.has(where.id) ? { id: where.id } : null),
    },
    memberAgentConversationParticipant: {
      findFirst: ({ where }: { where: { memberId: string } }) =>
        Effect.succeed(
          world.participantMemberIds.has(where.memberId) ? { id: where.memberId } : null,
        ),
    },
    memberAgentConversationUserMessage: {
      findUnique: ({ where }: { where: { id: string } }) =>
        Effect.succeed(
          world.userMessages.has(where.id)
            ? {
                ...world.userMessages.get(where.id),
                attachments: world.attachments
                  .filter(({ userMessageId }) => userMessageId === where.id)
                  .map(({ fileUploadId }) => ({
                    fileUpload: world.files.find(({ id }) => id === fileUploadId),
                  })),
              }
            : null,
        ),
    },
    memberAgentConversationQueuedMessage: {
      findMany: ({ where }: { where: QueuedMessageWhere }) =>
        Effect.succeed(
          world.queuedMessages.filter(
            (row) =>
              row.conversationId === where.conversationId &&
              row.kind === where.kind &&
              where.status.in.includes(row.status),
          ),
        ),
    },
    memberAgentConversationAttachment: {
      findUnique: ({ where }: { where: { fileUploadId: string } }) =>
        Effect.sync(() => {
          const attachment = world.attachments.find(
            (row) => row.fileUploadId === where.fileUploadId,
          );
          const file = world.files.find((row) => row.id === where.fileUploadId);

          if (attachment === undefined || file === undefined) return null;

          return {
            ...attachment,
            fileUpload: file,
            userMessage:
              attachment.userMessageId === null
                ? null
                : { conversationId: attachment.conversationId },
            assistantMessage:
              attachment.userMessageId === null
                ? { conversationId: attachment.conversationId }
                : null,
          };
        }),
    },
    fileUpload: {
      create: ({ data }: { data: FileRow }) =>
        Effect.sync(() => {
          world.files.push({ ...data, attached: false });

          return data;
        }),
      findFirst: ({ where }: { where: { id: string; memberId: string } }) =>
        Effect.succeed(
          world.files.find(
            (row) =>
              row.id === where.id &&
              row.memberId === where.memberId &&
              row.agentAttachmentSource !== null &&
              !row.attached,
          ) ?? null,
        ),
      findMany: ({ where }: { where: FileUploadWhere }) =>
        Effect.succeed(world.files.filter((row) => matchesFileWhere(row, where))),
      update: ({ where, data }: { where: { id: string }; data: Partial<FileRow> }) =>
        Effect.sync(() => {
          const file = world.files.find((row) => row.id === where.id);

          if (file === undefined) throw new Error(`missing file ${where.id}`);

          Object.assign(file, data);

          return file;
        }),
      delete: ({ where }: { where: { id: string } }) =>
        Effect.succeed(world.files.find((row) => row.id === where.id) ?? null),
    },
  } as unknown as Context.Tag.Service<typeof PrismaService>);

const s3Stub = (world: World) =>
  Layer.succeed(S3Service, {
    agentAttachmentsBucket: "agent-attachments-test",
    createAgentAttachmentUpload: ({ key }: { key: string }) =>
      Effect.succeed(`https://uploads.test/${key}`),
    headAgentAttachment: (key: string) =>
      Effect.sync(() => {
        const file =
          world.files.find((row) => key.endsWith(`${row.id}-${row.fileName}`)) ?? world.files[0];

        return {
          contentLength: file?.fileSize ?? 0,
          contentType: file?.mimeType ?? "application/octet-stream",
          etag: "etag",
        };
      }),
    copyAgentAttachment: ({ destinationKey }: { destinationKey: string }) =>
      Effect.sync(() => {
        world.copies.push(destinationKey);
      }),
    deleteAgentAttachment: () => Effect.void,
    getAgentAttachment: (key: string, options?: { expiresIn?: number; fileName?: string }) =>
      Effect.sync(() => {
        world.signed.push(key);

        return `https://signed.test/${key}?expires=${options?.expiresIn ?? "default"}`;
      }),
    getFile: (options: PresignedFile) =>
      Effect.sync(() => {
        world.presigned.push(options);

        return `https://${options.cdn}.test/${options.key}`;
      }),
  } as unknown as Context.Tag.Service<typeof S3Service>);

const preparedStub = { execute: () => Effect.succeed([]) };

const drizzleStub = Layer.succeed(Drizzle, {
  select: () => ({
    from: () => ({
      where: () => ({
        orderBy: () => ({ limit: () => ({ prepare: () => preparedStub }) }),
      }),
    }),
  }),
} as unknown as Context.Tag.Service<typeof Drizzle>);

const attachmentsLayer = (world: World) =>
  AgentAttachments.Default.pipe(
    Layer.provide(
      Layer.mergeAll(
        prismaStub(world),
        s3Stub(world),
        AnalyticsTestLayer,
        drizzleStub,
        KeyValueStore.layerMemory,
        Layer.succeed(BetterAuth, {} as unknown as Context.Tag.Service<typeof BetterAuth>),
        Layer.succeed(
          RedisClientService,
          {} as unknown as Context.Tag.Service<typeof RedisClientService>,
        ),
      ),
    ),
  );

const withService = <A, E>(
  world: World,
  use: (service: AgentAttachments) => Effect.Effect<A, E, BackgroundJobs | BackgroundJobsTest>,
) =>
  AgentAttachments.pipe(
    Effect.flatMap(use),
    Effect.provide(Layer.merge(attachmentsLayer(world), BackgroundJobsTestLayer)),
  );

const FailingBackgroundJobsLayer = Layer.succeed(BackgroundJobs, (() =>
  Effect.fail(
    new AddJobError({ jobId: "ingest-video-to-mux", originalError: Option.none() }),
  )) as unknown as BackgroundJobs);

const videoFile = () =>
  imageFile({
    id: "file_2",
    fileName: "clip.mp4",
    mimeType: "video/mp4",
    objectUrl: `unfinished/${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_2-clip.mp4`,
  });

const finalizeOptions = {
  actor: actorFor("member_owner"),
  conversationId: CONVERSATION_ID,
  userMessageId: USER_MESSAGE_ID,
  attachmentIds: ["file_1", "file_2"],
};

describe("agent attachment finalization", () => {
  it.effect("rejects a repeated attachment id", () => {
    const world = makeWorld({ files: [imageFile()] });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          service.finalize({
            actor: actorFor("member_owner"),
            conversationId: CONVERSATION_ID,
            userMessageId: USER_MESSAGE_ID,
            attachmentIds: ["file_1", "file_1"],
          }),
        );

        expect(error._tag).toBe("GenericError");
        expect(world.copies).toEqual([]);
      }),
    );
  });

  it.effect("accepts an exact retry after the message and attachments are persisted", () => {
    const world = makeWorld({
      files: [
        imageFile({
          objectUrl: `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
          attached: true,
        }),
      ],
      userMessages: new Map([
        [USER_MESSAGE_ID, { conversationId: CONVERSATION_ID, authorId: "member_owner" }],
      ]),
      attachments: [
        {
          fileUploadId: "file_1",
          userMessageId: USER_MESSAGE_ID,
          conversationId: CONVERSATION_ID,
        },
      ],
    });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const finalized = yield* service.finalize({
          actor: actorFor("member_owner"),
          conversationId: CONVERSATION_ID,
          userMessageId: USER_MESSAGE_ID,
          attachmentIds: ["file_1"],
        });

        expect(finalized.map(({ id }) => id)).toEqual(["file_1"]);
        expect(world.copies).toEqual([]);
      }),
    );
  });

  it.effect("rejects a persisted message retry with a different attachment set", () => {
    const world = makeWorld({
      files: [
        imageFile({
          objectUrl: `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
          attached: true,
        }),
        imageFile({ id: "file_2", memberId: "member_other" }),
      ],
      userMessages: new Map([
        [USER_MESSAGE_ID, { conversationId: CONVERSATION_ID, authorId: "member_owner" }],
      ]),
      attachments: [
        {
          fileUploadId: "file_1",
          userMessageId: USER_MESSAGE_ID,
          conversationId: CONVERSATION_ID,
        },
      ],
    });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          service.finalize({
            actor: actorFor("member_owner"),
            conversationId: CONVERSATION_ID,
            userMessageId: USER_MESSAGE_ID,
            attachmentIds: ["file_2"],
          }),
        );

        expect(error._tag).toBe("NotAllowedError");
        expect(world.copies).toEqual([]);
      }),
    );
  });

  it.effect("rejects an exact attachment replay from a different conversation participant", () => {
    const world = makeWorld({
      participantMemberIds: new Set(["member_other"]),
      files: [
        imageFile({
          objectUrl: `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
          attached: true,
        }),
      ],
      userMessages: new Map([
        [USER_MESSAGE_ID, { conversationId: CONVERSATION_ID, authorId: "member_owner" }],
      ]),
      attachments: [
        {
          fileUploadId: "file_1",
          userMessageId: USER_MESSAGE_ID,
          conversationId: CONVERSATION_ID,
        },
      ],
    });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          service.finalize({
            actor: actorFor("member_other"),
            conversationId: CONVERSATION_ID,
            userMessageId: USER_MESSAGE_ID,
            attachmentIds: ["file_1"],
          }),
        );

        expect(error._tag).toBe("NotAllowedError");
        expect(world.copies).toEqual([]);
      }),
    );
  });

  it.effect("promotes each file to an id-prefixed key", () => {
    const world = makeWorld({
      files: [
        imageFile(),
        imageFile({
          id: "file_2",
          objectUrl: `unfinished/${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_2-photo.png`,
        }),
      ],
    });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const finalized = yield* service.finalize({
          actor: actorFor("member_owner"),
          conversationId: CONVERSATION_ID,
          userMessageId: USER_MESSAGE_ID,
          attachmentIds: ["file_1", "file_2"],
        });

        expect(world.copies).toEqual([
          `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
          `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_2-photo.png`,
        ]);
        expect(finalized.map((attachment) => attachment.status)).toEqual([
          "finalized",
          "finalized",
        ]);
      }),
    );
  });
});

describe("agent attachment video ingest", () => {
  it.effect("schedules one ingest per finalized video and none for images", () => {
    const world = makeWorld({ files: [imageFile(), videoFile()] });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* service.finalize(finalizeOptions);

        const jobs = yield* bgJobs.getScheduledJobs;

        expect(world.copies).toHaveLength(2);
        expect(
          jobs.filter(({ jobId }) => jobId === "ingest-video-to-mux").map(({ payload }) => payload),
        ).toStrictEqual([{ fileUploadId: "file_2" }]);
      }),
    );
  });

  it.effect("finalizes the message when the ingest cannot be scheduled", () => {
    const world = makeWorld({ files: [imageFile(), videoFile()] });

    return Effect.gen(function* () {
      const service = yield* AgentAttachments;

      const finalized = yield* service.finalize(finalizeOptions);

      expect(finalized.map(({ id }) => id)).toStrictEqual(["file_1", "file_2"]);
    }).pipe(Effect.provide(Layer.merge(attachmentsLayer(world), FailingBackgroundJobsLayer)));
  });
});

describe("agent attachment draft restore", () => {
  const finalizedDraft = () =>
    makeWorld({
      files: [
        imageFile({
          objectUrl: `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
        }),
      ],
    });

  const queuedRow = (status: string, kind = "Queued"): QueuedMessageRow => ({
    conversationId: CONVERSATION_ID,
    kind,
    status,
    attachmentIds: ["file_1"],
  });

  it.effect("returns a finalized draft file that no queued message holds", () => {
    const world = finalizedDraft();

    return withService(world, (service) =>
      Effect.gen(function* () {
        const restored = yield* service.restore(CONVERSATION_ID, actorFor("member_owner"));

        expect(restored.map((attachment) => attachment.id)).toEqual(["file_1"]);
      }),
    );
  });

  it.effect("hides a file that a pending or claimed queued message will deliver", () => {
    const pending = finalizedDraft();

    pending.queuedMessages.push(queuedRow("Pending"));

    const claimed = finalizedDraft();

    claimed.queuedMessages.push(queuedRow("Claimed"));

    return Effect.gen(function* () {
      const whilePending = yield* withService(pending, (service) =>
        service.restore(CONVERSATION_ID, actorFor("member_owner")),
      );
      const whileClaimed = yield* withService(claimed, (service) =>
        service.restore(CONVERSATION_ID, actorFor("member_owner")),
      );

      expect(whilePending).toEqual([]);
      expect(whileClaimed).toEqual([]);
    });
  });

  it.effect("returns the file again once the queued message is consumed", () => {
    const world = finalizedDraft();

    world.queuedMessages.push(queuedRow("Consumed"));

    return withService(world, (service) =>
      Effect.gen(function* () {
        const restored = yield* service.restore(CONVERSATION_ID, actorFor("member_owner"));

        expect(restored.map((attachment) => attachment.id)).toEqual(["file_1"]);
      }),
    );
  });

  it.effect("ignores steer and compaction rows when hiding queued files", () => {
    const world = finalizedDraft();

    world.queuedMessages.push(queuedRow("Pending", "Steer"));

    return withService(world, (service) =>
      Effect.gen(function* () {
        const restored = yield* service.restore(CONVERSATION_ID, actorFor("member_owner"));

        expect(restored.map((attachment) => attachment.id)).toEqual(["file_1"]);
      }),
    );
  });
});

describe("agent attachment draft conversations", () => {
  it.effect("reserves against a conversation row that does not exist yet", () => {
    const world = makeWorld();

    return withService(world, (service) =>
      Effect.gen(function* () {
        const reserved = yield* service.reserve({
          actor: actorFor("member_owner"),
          conversationId: "conversation_draft",
          userMessageId: USER_MESSAGE_ID,
          fileName: "photo.png",
          mimeType: "image/png",
          fileSize: 1024,
          source: "picker",
        });

        expect(reserved.uploadUrl).toContain(
          `unfinished/${ORG_ID}/conversation_draft/${USER_MESSAGE_ID}/`,
        );
        expect(reserved.uploadUrl.endsWith("-photo.png")).toBe(true);

        const stored = world.files.find((row) => row.id === reserved.attachment.id);

        expect(stored?.agentConversationId).toBeNull();
      }),
    );
  });

  it.effect("links the reservation to a conversation row that already exists", () => {
    const world = makeWorld();

    return withService(world, (service) =>
      Effect.gen(function* () {
        const reserved = yield* service.reserve({
          actor: actorFor("member_owner"),
          conversationId: CONVERSATION_ID,
          userMessageId: USER_MESSAGE_ID,
          fileName: "photo.png",
          mimeType: "image/png",
          fileSize: 1024,
          source: "picker",
        });

        const stored = world.files.find((row) => row.id === reserved.attachment.id);

        expect(stored?.agentConversationId).toBe(CONVERSATION_ID);
      }),
    );
  });

  it.effect("rejects a conversation owned by another member", () => {
    const world = makeWorld();

    return withService(world, (service) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          service.reserve({
            actor: actorFor("member_stranger"),
            conversationId: CONVERSATION_ID,
            userMessageId: USER_MESSAGE_ID,
            fileName: "photo.png",
            mimeType: "image/png",
            fileSize: 1024,
            source: "picker",
          }),
        );

        expect(error._tag).toBe("NotAllowedError");
      }),
    );
  });

  it.effect("treats a subagent's conversation as not found, even for the chat's owner", () => {
    const world = makeWorld();

    world.conversations.set("conversation_subagent", {
      organizationId: ORG_ID,
      memberId: "member_owner",
      deletedAt: null,
      parentId: CONVERSATION_ID,
    });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          service.reserve({
            actor: actorFor("member_owner"),
            conversationId: "conversation_subagent",
            userMessageId: USER_MESSAGE_ID,
            fileName: "photo.png",
            mimeType: "image/png",
            fileSize: 1024,
            source: "picker",
          }),
        );

        expect(error._tag).toBe("NotFoundError");
        expect(world.files).toStrictEqual([]);
      }),
    );
  });
});

describe("agent attachment content", () => {
  const sentImage = () =>
    makeWorld({
      files: [
        imageFile({
          objectUrl: `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
          attached: true,
        }),
      ],
      attachments: [
        { fileUploadId: "file_1", userMessageId: USER_MESSAGE_ID, conversationId: CONVERSATION_ID },
      ],
    });

  it.effect("signs an hour-long url for a member the conversation is shared with", () => {
    const world = sentImage();

    return withService(world, (service) =>
      Effect.gen(function* () {
        const url = yield* service.content("file_1", actorFor("member_reader"));

        expect(url).toContain("expires=3600");
        expect(world.signed).toEqual([
          `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
        ]);
      }),
    );
  });

  it.effect("rejects a member the conversation is not shared with", () => {
    const world = sentImage();

    world.accessibleConversationIds.clear();

    return withService(world, (service) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(service.content("file_1", actorFor("member_stranger")));

        expect(error._tag).toBe("NotAllowedError");
        expect(world.signed).toEqual([]);
      }),
    );
  });

  it.effect("refuses to inline a non-image attachment", () => {
    const world = sentImage();
    const [file] = world.files;

    if (file !== undefined) file.mimeType = "application/pdf";

    return withService(world, (service) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(service.content("file_1", actorFor("member_owner")));

        expect(error._tag).toBe("NotFoundError");
      }),
    );
  });

  it.effect("serves an owned draft file that has no attachment row yet", () => {
    const world = makeWorld({ files: [imageFile()] });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const url = yield* service.content("file_1", actorFor("member_owner"));

        expect(url).toContain(
          `unfinished/${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
        );
      }),
    );
  });

  it.effect("rejects a draft file owned by somebody else", () => {
    const world = makeWorld({ files: [imageFile()] });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(service.content("file_1", actorFor("member_stranger")));

        expect(error._tag).toBe("NotFoundError");
      }),
    );
  });
});

describe("agent attachment download", () => {
  const sentFile = (overrides: Partial<FileRow> = {}) =>
    makeWorld({
      files: [
        imageFile({
          objectUrl: `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
          attached: true,
          width: 3000,
          imageAnimated: false,
          transformStatus: "Completed",
          transformRevision: LADDER_REVISION,
          ...overrides,
        }),
      ],
      attachments: [
        { fileUploadId: "file_1", userMessageId: USER_MESSAGE_ID, conversationId: CONVERSATION_ID },
      ],
    });

  it.effect("presigns the largest jpeg rung from aphrodite for a transformed image", () => {
    const world = sentFile();

    return withService(world, (service) =>
      Effect.gen(function* () {
        const response = yield* service.download({
          id: "file_1",
          actor: actorFor("member_reader"),
          variant: "jpeg",
        });

        expect(response).toEqual({
          url: `https://aphrodite.test/${ORG_ID}/variants/file_1/w2560.jpeg`,
          fileName: "photo.jpg",
          mimeType: "image/jpeg",
        });
        expect(world.presigned).toEqual([
          {
            key: `${ORG_ID}/variants/file_1/w2560.jpeg`,
            cdn: "aphrodite",
            fileName: "photo.jpg",
            expireIn: AGENT_ATTACHMENT_URL_EXPIRY_SECONDS,
          },
        ]);
        expect(world.signed).toEqual([]);
      }),
    );
  });

  it.effect("signs the original from the agent bucket for a pdf", () => {
    const world = sentFile({
      fileName: "report.pdf",
      mimeType: "application/pdf",
      objectUrl: `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-report.pdf`,
      width: null,
      transformStatus: null,
      transformRevision: 0,
    });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const response = yield* service.download({
          id: "file_1",
          actor: actorFor("member_reader"),
          variant: "jpeg",
        });

        expect(response).toEqual({
          url: `https://signed.test/${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-report.pdf?expires=default`,
          fileName: "report.pdf",
          mimeType: "application/pdf",
        });
        expect(world.presigned).toEqual([]);
      }),
    );
  });

  it.effect("signs the original while the image transform is pending", () => {
    const world = sentFile({ transformStatus: "Pending", transformRevision: 0 });

    return withService(world, (service) =>
      Effect.gen(function* () {
        const response = yield* service.download({
          id: "file_1",
          actor: actorFor("member_reader"),
          variant: "jpeg",
        });

        expect(response.fileName).toBe("photo.png");
        expect(response.mimeType).toBe("image/png");
        expect(world.signed).toEqual([
          `${ORG_ID}/${CONVERSATION_ID}/${USER_MESSAGE_ID}/file_1-photo.png`,
        ]);
        expect(world.presigned).toEqual([]);
      }),
    );
  });

  it.effect("signs the original when no variant is requested", () => {
    const world = sentFile();

    return withService(world, (service) =>
      Effect.gen(function* () {
        const response = yield* service.download({
          id: "file_1",
          actor: actorFor("member_reader"),
          variant: undefined,
        });

        expect(response.mimeType).toBe("image/png");
        expect(world.presigned).toEqual([]);
        expect(world.signed).toHaveLength(1);
      }),
    );
  });
});
