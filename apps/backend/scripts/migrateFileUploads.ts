import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { SET_CONNECT_CAPTURE_OFF_SQL } from "@reintersect/effect/utils";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const handleDataUrl = (src: string) => {
  const [header, base64Data] = src.split(",");
  const [, rawMimeType] = header.split(":");
  const [mimeType] = rawMimeType.split(";");
  const byteCharacters = atob(base64Data);
  const byteArray = new Uint8Array(byteCharacters.length);

  for (let i = 0; i < byteCharacters.length; i++) {
    byteArray[i] = byteCharacters.charCodeAt(i);
  }

  const blob = new Blob([byteArray], { type: mimeType });
  return { blob, mimeType };
};

type Options = {
  orgId: string;
  memberId: string;
  location: "Post" | "Comment" | "Message";
  locationId: string;
};

const processPost = async (post) => {
  const { id, content } = post;
  const options: Options = {
    orgId: post.team.orgId,
    memberId: post.authorId,
    location: "Post" as const,
    locationId: id,
  };

  const updatedCount = await processContent(content, options);

  if (updatedCount === 0) {
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(SET_CONNECT_CAPTURE_OFF_SQL);
    await tx.teamMessageBoardPost.update({
      where: { id },
      data: { content },
    });
  });

  console.log(`Updated ${updatedCount} nodes in post ${id}`);
  count += updatedCount;
};

const processComment = async (comment) => {
  const { id, content } = comment;
  const options = {
    orgId: comment.post.team.orgId,
    memberId: comment.authorId,
    location: "Comment" as const,
    locationId: id,
  };
  const updatedCount = await processContent(content, options);

  if (updatedCount === 0) {
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(SET_CONNECT_CAPTURE_OFF_SQL);
    await tx.teamMessageBoardPostComment.update({
      where: { id },
      data: { content },
    });
  });

  console.log(`Updated ${updatedCount} nodes in comment ${id}`);
  count += updatedCount;
};

const processMessage = async (message) => {
  const { id, content } = message;
  const options = {
    orgId: message.fromMember.organizationId,
    memberId: message.fromMemberId,
    location: "Message" as const,
    locationId: id,
  };

  const updatedCount = await processContent(content, options);

  if (updatedCount === 0) {
    return;
  }

  await prisma.memberChatMessage.update({
    where: { id },
    data: { content },
  });

  console.log(`Updated ${updatedCount} nodes in message ${id}`);
  count += updatedCount;
};

const processContent = async (content: JSONContent, options: options) => {
  const nodes = getMatchingNodes(content, ["file", "image"]);
  let updatedCount = 0;
  for (const node of nodes) {
    if (await processNode(node, options)) {
      updatedCount++;
    }
  }
  return updatedCount;
};

const processNode = async (node, options: options) => {
  // console.log("----------------Starting node---------");
  // console.log(node);
  // console.log("--------------------------------");

  let updated = false;
  switch (node.type) {
    case "image":
      updated = await handleImageNode(node, options);
      break;
    case "file":
      updated = await handleFileNode(node, options);
      break;
    default:
      updated = false;
      break;
  }

  // console.log("----------------Ending node---------");
  // console.log(node);
  // console.log("--------------------------------");
  return updated;
};

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/avif": "avif",
};

const handleImageNode = async (imageNode, options: options) => {
  const { id, title, src } = imageNode.attrs;
  if (id) {
    console.log(`Skipping image ${id} as it already has an Id`);
    return false;
  }

  if (typeof src !== "string" || !src.startsWith("data:")) {
    console.error("Skipping image — src is not a data URL");
    return false;
  }

  const { blob, mimeType } = handleDataUrl(src);
  const fileName = title;
  const fileSize = blob.size;

  const uploadId = createId();
  const key = `${options.orgId}/files/${uploadId}`;
  await handleUpload(key, await blob.arrayBuffer());

  await prisma.fileUpload.create({
    data: {
      id: uploadId,
      memberId: options.memberId,
      fileName: fileName,
      mimeType: mimeType,
      fileSize: fileSize,
      uploadLocation: options.location,
      locationId: options.locationId,
      bucket: "aphrodite",
      objectUrl: key,
      status: "Uploaded",
    },
  });

  imageNode.attrs.id = uploadId;
  imageNode.attrs.src = uploadId;

  const extension = MIME_TO_EXT[mimeType] ?? mimeType.split("/")[1] ?? "unknown";
  imageNode.attrs.title = fileName ?? `image.${extension}`;

  return true;
};

const handleFileNode = async (fileNode, options: options) => {
  const { id, title, file } = fileNode.attrs;
  if (id) {
    console.log(`Skipping file ${id} as it already has an Id`);
    return false;
  }

  if (typeof file !== "string" || !file.startsWith("data:")) {
    console.error("Skipping file — file attr is not a data URL");
    return false;
  }

  const { blob, mimeType } = handleDataUrl(file);
  const fileSize = blob.size;
  const fileName = title;
  const fileBuffer = await blob.arrayBuffer();

  const uploadId = createId();
  const key = `${options.orgId}/files/${uploadId}`;
  await handleUpload(key, fileBuffer);

  await prisma.fileUpload.create({
    data: {
      id: uploadId,
      memberId: options.memberId,
      fileName: fileName,
      mimeType: mimeType,
      fileSize: fileSize,
      uploadLocation: options.location,
      locationId: options.locationId,
      bucket: "aphrodite",
      objectUrl: key,
      status: "Uploaded",
    },
  });

  fileNode.attrs.id = uploadId;
  delete fileNode.attrs.file;
  fileNode.attrs.type = mimeType;
  fileNode.attrs.size = fileSize;
  fileNode.attrs.title = fileName;

  return true;
};

const handleUpload = (key: string, file: ArrayBuffer) => {
  const program = Effect.gen(function* () {
    const { uploadFile } = yield* S3Service;
    return yield* uploadFile({ key, file, bucket: "aphrodite" });
  });
  return Effect.runPromise(program.pipe(Effect.provide(S3Service.Default)));
};

const BATCH_SIZE = 50;
let count = 0;

/* eslint-disable @typescript-eslint/no-explicit-any */
async function processBatch(
  label: string,
  fetch: (skip: number, take: number) => Promise<any[]>,
  process: (item: any) => Promise<void>,
) {
  /* eslint-enable @typescript-eslint/no-explicit-any */
  let offset = 0;
  console.log(`Checking ${label} for files (batch size: ${BATCH_SIZE})`);

  while (true) {
    const items = await fetch(offset, BATCH_SIZE);
    if (items.length === 0) break;

    for (const item of items) {
      await process(item);
    }

    offset += BATCH_SIZE;
    if (items.length < BATCH_SIZE) break;
  }
}

await processBatch(
  "posts",
  (skip, take) =>
    prisma.teamMessageBoardPost.findMany({
      skip,
      take,
      include: { team: { select: { orgId: true } } },
    }),
  processPost,
);

await processBatch(
  "comments",
  (skip, take) =>
    prisma.teamMessageBoardPostComment.findMany({
      where: { postId: { not: null } },
      skip,
      take,
      include: { post: { include: { team: { select: { orgId: true } } } } },
    }),
  processComment,
);

await processBatch(
  "messages",
  (skip, take) =>
    prisma.memberChatMessage.findMany({
      skip,
      take,
      include: { fromMember: { select: { organizationId: true } } },
    }),
  processMessage,
);

console.log(`${count} nodes updated`);
