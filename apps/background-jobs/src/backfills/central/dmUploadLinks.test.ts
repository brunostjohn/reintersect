import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { DmUploadLinksBackfill } from "./dmUploadLinks";

const CUTOFF = new Date("2001-01-01T00:00:00.000Z");
const BEFORE = new Date("2000-06-01T00:00:00.000Z");
const AFTER = new Date("2001-06-01T00:00:00.000Z");
const OTHER_ORG = "backfill-dm-links-other-org";
const OTHER_MEMBER = "backfill-dm-links-other-member";
const OTHER_PARTNER = "backfill-dm-links-other-partner";
const FIRST_MESSAGE_ID = "dm-link-a";
const SECOND_MESSAGE_ID = "dm-link-b";
const OTHER_MESSAGE_ID = "dm-link-other";
const BULK_MESSAGE_ID = "dm-link-bulk";
const BULK_UPLOADS = 520;
const EVERYWHERE: BackfillScope = { kind: "all" };
const HOME_WORKSPACE: BackfillScope = { kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID] };

const imageNode = (id: string) => ({ type: "image", attrs: { id, src: id } });

const imageDocument = (ids: ReadonlyArray<string>) => ({
  type: "doc",
  content: Array.map(ids, imageNode),
});

interface UploadFixture {
  readonly id: string;
  readonly memberId: string;
  readonly uploadLocation: "Message" | "Post";
  readonly locationId: string;
  readonly createdAt?: Date;
}

const upload = ({ id, createdAt = BEFORE, ...placement }: UploadFixture) => ({
  id,
  fileName: `${id}.png`,
  mimeType: "image/png",
  fileSize: 10,
  bucket: "aphrodite",
  objectUrl: `org/files/${id}`,
  status: "Uploaded" as const,
  createdAt,
  ...placement,
});

const seedUploads = Effect.gen(function* () {
  const db = yield* PrismaService;

  const bruno = yield* db.member.findUniqueOrThrow({ where: { id: BRUNO_MEMBER_ID } });
  const fabia = yield* db.member.findUniqueOrThrow({ where: { id: FABIA_MEMBER_ID } });

  yield* db.organization.create({
    data: { id: OTHER_ORG, name: "DM links other", createdAt: BEFORE },
  });
  yield* db.member.createMany({
    data: [
      { id: OTHER_MEMBER, organizationId: OTHER_ORG, userId: bruno.userId, role: "member" },
      { id: OTHER_PARTNER, organizationId: OTHER_ORG, userId: fabia.userId, role: "member" },
    ],
  });
  yield* db.memberChatMessage.createMany({
    data: [
      {
        id: FIRST_MESSAGE_ID,
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: FABIA_MEMBER_ID,
        content: imageDocument(["upload-a", "upload-post", "upload-late"]),
        createdAt: BEFORE,
      },
      {
        id: SECOND_MESSAGE_ID,
        fromMemberId: FABIA_MEMBER_ID,
        toMemberId: BRUNO_MEMBER_ID,
        content: imageDocument(["upload-b"]),
        createdAt: BEFORE,
      },
      {
        id: OTHER_MESSAGE_ID,
        fromMemberId: OTHER_MEMBER,
        toMemberId: OTHER_PARTNER,
        content: imageDocument(["upload-other"]),
        createdAt: BEFORE,
      },
    ],
  });
  yield* db.fileUpload.createMany({
    data: [
      upload({
        id: "upload-a",
        memberId: BRUNO_MEMBER_ID,
        uploadLocation: "Message",
        locationId: FIRST_MESSAGE_ID,
      }),
      upload({
        id: "upload-post",
        memberId: BRUNO_MEMBER_ID,
        uploadLocation: "Post",
        locationId: "some-post",
      }),
      upload({
        id: "upload-late",
        memberId: BRUNO_MEMBER_ID,
        uploadLocation: "Message",
        locationId: FIRST_MESSAGE_ID,
        createdAt: AFTER,
      }),
      upload({
        id: "upload-b",
        memberId: FABIA_MEMBER_ID,
        uploadLocation: "Message",
        locationId: SECOND_MESSAGE_ID,
      }),
      upload({
        id: "upload-removed",
        memberId: FABIA_MEMBER_ID,
        uploadLocation: "Message",
        locationId: SECOND_MESSAGE_ID,
      }),
      upload({
        id: "upload-other",
        memberId: OTHER_MEMBER,
        uploadLocation: "Message",
        locationId: OTHER_MESSAGE_ID,
      }),
    ],
  });
});

const UNLINKED = {
  "upload-a": null,
  "upload-b": null,
  "upload-late": null,
  "upload-other": null,
  "upload-post": null,
  "upload-removed": null,
};

const linkedMessageIds = Effect.gen(function* () {
  const db = yield* PrismaService;

  const uploads = yield* db.fileUpload.findMany({
    where: { id: { in: Object.keys(UNLINKED) } },
    select: { id: true, memberChatMessageId: true },
  });

  return Object.fromEntries(
    Array.map(uploads, ({ id, memberChatMessageId }) => [id, memberChatMessageId]),
  );
});

const processRequest = (
  memberId: string,
  scope: BackfillScope = EVERYWHERE,
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "member", id: memberId, workspaceIds: [REINTERSECT_ORG_ID], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discoveredMemberIds = Effect.fn("test.dmUploadLinks.discover")(function* (
  scope: BackfillScope,
) {
  const page = yield* DmUploadLinksBackfill.discover({
    scope,
    cutoff: CUTOFF,
    cursor: null,
    parameters: {},
  });

  return Array.map(page.items, ({ id }) => id);
});

const testLayer = () => createAllDbsLayer({ seed: true });

describe("DmUploadLinksBackfill", () => {
  it.effect(
    "previews, then links only uploads a message still references at its own location, once",
    () =>
      Effect.gen(function* () {
        yield* seedUploads;

        const previewed = yield* discoveredMemberIds(EVERYWHERE);
        const beforeRun = yield* linkedMessageIds;
        const bruno = yield* DmUploadLinksBackfill.process(processRequest(BRUNO_MEMBER_ID));
        const fabia = yield* DmUploadLinksBackfill.process(processRequest(FABIA_MEMBER_ID));

        const linked = yield* linkedMessageIds;

        expect(previewed).toEqual([OTHER_MEMBER, BRUNO_MEMBER_ID, FABIA_MEMBER_ID]);
        expect(beforeRun).toEqual(UNLINKED);
        expect(bruno).toEqual({ status: "succeeded", metrics: { uploads: 1 } });
        expect(fabia).toEqual({ status: "succeeded", metrics: { uploads: 1 } });
        expect(linked).toEqual({
          ...UNLINKED,
          "upload-a": FIRST_MESSAGE_ID,
          "upload-b": SECOND_MESSAGE_ID,
        });

        const rerun = yield* DmUploadLinksBackfill.process(processRequest(BRUNO_MEMBER_ID));
        const unreferenced = yield* DmUploadLinksBackfill.process(processRequest(FABIA_MEMBER_ID));

        expect(rerun).toEqual({ status: "skipped", reason: "no_referenced_uploads" });
        expect(unreferenced).toEqual({ status: "skipped", reason: "no_referenced_uploads" });
        expect(yield* linkedMessageIds).toEqual(linked);
        expect(yield* discoveredMemberIds(EVERYWHERE)).toEqual([OTHER_MEMBER, FABIA_MEMBER_ID]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "leaves a workspace outside the scope alone and finishes one member at a time",
    () =>
      Effect.gen(function* () {
        yield* seedUploads;

        const inScope = yield* discoveredMemberIds(HOME_WORKSPACE);
        const outside = yield* DmUploadLinksBackfill.process(
          processRequest(OTHER_MEMBER, HOME_WORKSPACE),
        );

        yield* DmUploadLinksBackfill.process(processRequest(BRUNO_MEMBER_ID, HOME_WORKSPACE));
        const paused = yield* linkedMessageIds;

        yield* DmUploadLinksBackfill.process(processRequest(FABIA_MEMBER_ID, HOME_WORKSPACE));
        const resumed = yield* linkedMessageIds;

        expect(inScope).toEqual([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]);
        expect(outside).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(paused).toEqual({ ...UNLINKED, "upload-a": FIRST_MESSAGE_ID });
        expect(resumed).toEqual({
          ...UNLINKED,
          "upload-a": FIRST_MESSAGE_ID,
          "upload-b": SECOND_MESSAGE_ID,
        });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "links more uploads than one batch holds",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const uploadIds = Array.makeBy(
          BULK_UPLOADS,
          (index) => `bulk-upload-${String(index).padStart(4, "0")}`,
        );

        yield* db.memberChatMessage.create({
          data: {
            id: BULK_MESSAGE_ID,
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: imageDocument(uploadIds),
            createdAt: BEFORE,
          },
        });
        yield* db.fileUpload.createMany({
          data: Array.map(uploadIds, (id) =>
            upload({
              id,
              memberId: BRUNO_MEMBER_ID,
              uploadLocation: "Message",
              locationId: BULK_MESSAGE_ID,
            }),
          ),
        });
        const result = yield* DmUploadLinksBackfill.process(processRequest(BRUNO_MEMBER_ID));
        const linked = yield* db.fileUpload.count({
          where: { memberChatMessageId: BULK_MESSAGE_ID },
        });

        expect(result).toEqual({ status: "succeeded", metrics: { uploads: BULK_UPLOADS } });
        expect(linked).toBe(BULK_UPLOADS);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
