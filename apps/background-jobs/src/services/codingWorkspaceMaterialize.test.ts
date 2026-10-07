import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MissingObjectCause, S3Error } from "@reintersect/effect/errors";
import {
  S3Service,
  VercelSandboxFileNotFoundError,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingWorkspaceMaterialize } from "./codingWorkspaceMaterialize";

interface AttachmentRow {
  readonly id: string;
  readonly fileName: string;
  readonly objectUrl: string;
  readonly messageAt: number;
  readonly position: number;
  readonly source: "user" | "assistant";
  readonly partCount?: number;
  readonly summaryShort?: string;
  readonly video?: {
    readonly thumbnailKey: string | null;
    readonly transcriptStatus: "Ready" | "Pending" | "None" | "Failed";
  };
}

const MOUNT = "/mnt/reintersect-attachments";

const uploadMimeType = (row: AttachmentRow) => {
  if (row.video !== undefined) return "video/mp4";

  return row.fileName.endsWith(".pdf") ? "application/pdf" : "text/markdown";
};

const attachmentRecord = (row: AttachmentRow) => {
  const message = { createdAt: new Date(row.messageAt) };

  return {
    position: row.position,
    userMessage: row.source === "user" ? message : null,
    assistantMessage: row.source === "assistant" ? message : null,
    fileUpload: {
      id: row.id,
      fileName: row.fileName,
      mimeType: uploadMimeType(row),
      fileSize: 3,
      bucket: row.video === undefined ? "agent-attachments" : "mux",
      objectUrl: row.objectUrl,
      pageCount: row.fileName.endsWith(".pdf") ? 2 : null,
      renderedPageCount: 0,
      derivative: {
        summaryShort: row.summaryShort ?? "",
        partCount: row.partCount ?? 0,
        thumbnailKey: row.video?.thumbnailKey ?? null,
      },
      videoAsset:
        row.video === undefined
          ? null
          : {
              durationMs: 83_000,
              status: "Ready",
              transcriptStatus: row.video.transcriptStatus,
            },
    },
  };
};

interface PartRow {
  readonly kind: string;
  readonly label: string;
  readonly text: string;
}

const PARTS_BY_UPLOAD: Partial<Record<string, ReadonlyArray<PartRow>>> = {
  upload1abcdef: [
    { kind: "Page", label: "1", text: "Revenue grew." },
    { kind: "Page", label: "2", text: "Costs fell." },
  ],
  video1abcdef: [{ kind: "Segment", label: "0:00", text: "[0:00] Welcome to the demo." }],
};

type SandboxFiles = Map<string, string | Uint8Array>;

interface PostFile {
  readonly id: string;
  readonly fileName: string;
  readonly location: "Post" | "Comment";
  readonly locationId: string;
}

const postFileRow = (file: PostFile) => ({
  id: file.id,
  fileName: file.fileName,
  mimeType: "application/pdf",
  fileSize: 3,
  bucket: "apollo",
  objectUrl: `org-1/files/${file.id}`,
  pageCount: 1,
  renderedPageCount: 0,
  uploadLocation: file.location,
  locationId: file.locationId,
  derivative: null,
});

const fileDoc = (ids: ReadonlyArray<string>) => ({
  type: "doc",
  content: ids.map((id) => ({ type: "file", attrs: { id } })),
});

const EMPTY_FOLDER_COMMAND = "printf '[]";

const createManifest = (files: SandboxFiles) => {
  if (!files.has("/reintersect/attachments/manifest.json")) {
    files.set("/reintersect/attachments/manifest.json", "[]\n");
  }

  return { exitCode: 0, stdout: "", stderr: "" };
};

const removePaths = (files: SandboxFiles, command: string) => {
  const paths = [...command.matchAll(/'([^']+)'/g)].map(([, path]) => path ?? "");

  for (const key of [...files.keys()]) {
    if (paths.some((path) => key === path || key.startsWith(`${path}/`))) files.delete(key);
  }

  return { exitCode: 0, stdout: "", stderr: "" };
};

interface LinkPathsOptions {
  readonly files: SandboxFiles;
  readonly command: string;
  readonly mounted: ReadonlyArray<string>;
}

const linkPaths = ({ files, command, mounted }: LinkPathsOptions) => {
  const linked = [
    ...command.matchAll(/if \[ -e '([^']+)' \]; then ln -sfn -- '[^']+' '([^']+)'.*'([^']+)'; fi/g),
  ].filter(([, target]) => mounted.includes(target ?? ""));

  for (const [, target, link] of linked) files.set(link ?? "", `-> ${target}`);

  return { exitCode: 0, stdout: linked.map((match) => `${match[3]}\n`).join(""), stderr: "" };
};

interface ReferenceRow {
  readonly webPageId: string;
  readonly url: string;
  readonly title: string;
  readonly version: number;
  readonly summaryShort: string;
  readonly sections: ReadonlyArray<{ readonly label: string; readonly text: string }>;
}

const referenceRecord = (row: ReferenceRow) => ({
  resource: {
    goneAt: null,
    webPage: {
      id: row.webPageId,
      normalizedUrl: row.url,
      title: row.title,
      seedTitle: null,
      status: "Ready",
      content: {
        version: row.version,
        partCount: row.sections.length,
        summaryShort: row.summaryShort,
      },
    },
  },
});

const referenceParts = (rows: ReadonlyArray<ReferenceRow>, webPageIds: ReadonlyArray<string>) =>
  rows
    .filter(({ webPageId }) => webPageIds.includes(webPageId))
    .flatMap(({ sections, webPageId }) =>
      sections.map((section, index) => ({
        webPageId,
        index,
        charCount: section.text.length,
        ...section,
      })),
    );

interface FixtureOptions {
  readonly rows: Array<AttachmentRow>;
  readonly references?: Array<ReferenceRow>;
  readonly mounted: ReadonlyArray<string>;
  readonly failingReads?: ReadonlyArray<string>;
  readonly failListing?: boolean;
  readonly postFiles?: ReadonlyArray<PostFile>;
}

const fixture = ({
  rows,
  mounted,
  failingReads = [],
  failListing = false,
  postFiles = [],
  references = [],
}: FixtureOptions) => {
  const files: SandboxFiles = new Map();
  const commands: Array<string> = [];
  const writes: Array<ReadonlyArray<string>> = [];
  const reads: Array<string> = [];
  const sandbox = {
    readFile: ({ path }: { readonly path: string }) => {
      const content = files.get(path);

      return typeof content === "string"
        ? Effect.succeed(content)
        : Effect.fail(
            new VercelSandboxFileNotFoundError({
              operation: "filesystem.read",
              resourceId: path,
              message: "The sandbox file was not found.",
            }),
          );
    },
    executeCommand: ({ command }: { readonly command: string }) =>
      Effect.sync(() => {
        commands.push(command);

        if (command.includes(EMPTY_FOLDER_COMMAND)) return createManifest(files);
        if (command.includes("rm -f -- ")) {
          return removePaths(files, command.slice(command.indexOf("rm -f -- ")));
        }

        return command.startsWith("rm -rf -- ")
          ? removePaths(files, command)
          : linkPaths({ files, command, mounted });
      }),
    writeFiles: (
      entries: ReadonlyArray<{ readonly path: string; readonly content: string | Uint8Array }>,
    ) =>
      Effect.sync(() => {
        writes.push(entries.map(({ path }) => path));
        for (const { path, content } of entries) files.set(path, content);
      }),
  } as unknown as VercelSandboxInstance;
  const dependencies = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationAttachment: {
        findMany: () =>
          failListing
            ? Effect.dieMessage("database offline")
            : Effect.sync(() => rows.map(attachmentRecord)),
      },
      fileUploadPart: {
        findMany: ({ where }: { readonly where: { readonly fileUploadId: string } }) =>
          Effect.succeed(PARTS_BY_UPLOAD[where.fileUploadId] ?? []),
      },
      referenceOccurrence: {
        findMany: () => Effect.sync(() => references.map(referenceRecord)),
      },
      webPageContentPart: {
        findMany: ({
          where,
        }: {
          readonly where: { readonly webPageId: { readonly in: string[] } };
        }) => Effect.succeed(referenceParts(references, where.webPageId.in)),
      },
      memberAgentConversation: {
        findUnique: () =>
          Effect.succeed({ initiatedFromPostId: postFiles.length === 0 ? null : "post-1" }),
      },
      teamMessageBoardPost: {
        findUnique: () =>
          Effect.succeed({
            content: fileDoc(
              postFiles.filter(({ location }) => location === "Post").map(({ id }) => id),
            ),
          }),
      },
      teamMessageBoardPostEvent: {
        findMany: () =>
          Effect.succeed(
            postFiles
              .filter(({ location }) => location === "Comment")
              .map((file) => ({
                id: `event-${file.locationId}`,
                reply: { id: file.locationId, content: fileDoc([file.id]) },
              })),
          ),
      },
      fileUpload: {
        findMany: ({ where }: { readonly where: { readonly id: { readonly in: string[] } } }) =>
          Effect.succeed(postFiles.filter(({ id }) => where.id.in.includes(id)).map(postFileRow)),
        findUnique: ({ where }: { readonly where: { readonly id: string } }) =>
          Effect.succeed({
            derivative: {
              summaryShort: rows.find((row) => row.id === where.id)?.summaryShort ?? "",
            },
          }),
      },
    } as unknown as PrismaService),
    Layer.succeed(S3Service, {
      agentAttachmentsBucket: "agent-attachments",
      readFile: ({ key }: { readonly key: string }) =>
        failingReads.includes(key)
          ? Effect.fail(new S3Error({ cause: new MissingObjectCause({ message: "gone" }) }))
          : Effect.sync(() => {
              reads.push(key);

              return new Uint8Array([4, 5, 6]);
            }),
      readAgentAttachment: (key: string) =>
        failingReads.includes(key)
          ? Effect.fail(new S3Error({ cause: new MissingObjectCause({ message: "gone" }) }))
          : Effect.sync(() => {
              reads.push(key);

              return new Uint8Array([1, 2, 3]);
            }),
    } as unknown as S3Service),
  );
  const layer = CodingWorkspaceMaterialize.Default.pipe(Layer.provide(dependencies));
  const ensure = CodingWorkspaceMaterialize.pipe(
    Effect.flatMap((service) =>
      service.ensure({ conversationId: "conversation-1", organizationId: "org-1", sandbox }),
    ),
  );

  return { commands, ensure, files, layer, reads, writes };
};

const UPLOAD: AttachmentRow = {
  id: "upload1abcdef",
  fileName: "report.pdf",
  objectUrl: "org-1/conversation-1/message-1/upload1abcdef-report.pdf",
  messageAt: 1,
  position: 0,
  source: "user",
  partCount: 2,
  summaryShort: "Quarterly results",
};
const OUTPUT: AttachmentRow = {
  id: "output9xyz12",
  fileName: "report.pdf",
  objectUrl: "org-1/conversation-1/reply-1/output9xyz12-report.pdf",
  messageAt: 2,
  position: 0,
  source: "assistant",
};
const COPIED: AttachmentRow = {
  id: "copied55abc",
  fileName: "notes.md",
  objectUrl: "org-1/other-conversation/message-9/copied55abc-notes.md",
  messageAt: 1,
  position: 1,
  source: "user",
};
const VIDEO: AttachmentRow = {
  id: "video1abcdef",
  fileName: "demo.mp4",
  objectUrl: "mux-upload-1",
  messageAt: 3,
  position: 0,
  source: "user",
  partCount: 1,
  summaryShort: "Product demo",
  video: { thumbnailKey: "org-1/thumbs/video1abcdef.jpg", transcriptStatus: "Ready" },
};
const PROCESSING_VIDEO: AttachmentRow = {
  ...VIDEO,
  partCount: 0,
  video: { thumbnailKey: null, transcriptStatus: "Pending" },
};
const MOUNTED = [
  `${MOUNT}/message-1/upload1abcdef-report.pdf`,
  `${MOUNT}/reply-1/output9xyz12-report.pdf`,
];

const manifestOf = (files: SandboxFiles) =>
  JSON.parse(String(files.get("/reintersect/attachments/manifest.json")));

describe("CodingWorkspaceMaterialize", () => {
  it.effect("links mounted files, copies the rest, writes sidecars and the manifest", () => {
    const test = fixture({ rows: [UPLOAD, OUTPUT, COPIED], mounted: MOUNTED });

    return Effect.gen(function* () {
      yield* test.ensure;

      expect(test.files.get("/reintersect/attachments/report.pdf")).toBe(`-> ${MOUNTED[0]}`);
      expect(test.files.get("/reintersect/attachments/report-output.pdf")).toBe(`-> ${MOUNTED[1]}`);
      expect(test.files.get("/reintersect/attachments/notes.md")).toEqual(
        new Uint8Array([1, 2, 3]),
      );
      expect(test.reads).toEqual([COPIED.objectUrl]);
      expect(test.files.get("/reintersect/attachments/report.pdf.txt")).toBe(
        "# report.pdf: Quarterly results\n\n[page 1]\nRevenue grew.\n\n[page 2]\nCosts fell.\n",
      );
      expect(manifestOf(test.files)).toStrictEqual([
        {
          id: UPLOAD.id,
          fileName: "report.pdf",
          path: "/reintersect/attachments/report.pdf",
          mimeType: "application/pdf",
          fileSize: 3,
          kind: "pdf",
          pageCount: 2,
          renderedPageCount: 0,
          summaryShort: "Quarterly results",
          textPath: "/reintersect/attachments/report.pdf.txt",
        },
        expect.objectContaining({ id: COPIED.id, path: "/reintersect/attachments/notes.md" }),
        expect.objectContaining({
          id: OUTPUT.id,
          path: "/reintersect/attachments/report-output.pdf",
          summaryShort: null,
          textPath: null,
        }),
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect(
    "adds only new attachments on later calls and skips writes when nothing changed",
    () => {
      const rows = [UPLOAD];
      const test = fixture({ rows, mounted: MOUNTED });

      return Effect.gen(function* () {
        yield* test.ensure;
        const writesAfterFirst = test.writes.length;

        yield* test.ensure;
        expect(test.writes).toHaveLength(writesAfterFirst);
        expect(test.commands.at(-1)).toBe("mkdir -p -- '/reintersect/attachments'");

        rows.push(OUTPUT);
        yield* test.ensure;
        expect(test.commands.at(-1)).toContain("report-output.pdf");
        expect(test.commands.at(-1)).not.toContain("'/reintersect/attachments/report.pdf'");
        expect(manifestOf(test.files).map((entry: { id: string }) => entry.id)).toEqual([
          UPLOAD.id,
          OUTPUT.id,
        ]);
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect("copies a conversation file whose mount path is not visible yet", () => {
    const test = fixture({ rows: [OUTPUT], mounted: [] });

    return Effect.gen(function* () {
      yield* test.ensure;

      expect(test.reads).toEqual([OUTPUT.objectUrl]);
      expect(test.files.get("/reintersect/attachments/report.pdf")).toEqual(
        new Uint8Array([1, 2, 3]),
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("keeps materializing the other files when one copy fails", () => {
    const test = fixture({
      rows: [UPLOAD, COPIED],
      mounted: MOUNTED,
      failingReads: [COPIED.objectUrl],
    });

    return Effect.gen(function* () {
      yield* test.ensure;

      expect(test.files.has("/reintersect/attachments/notes.md")).toBe(false);
      expect(manifestOf(test.files).map((entry: { id: string }) => entry.id)).toEqual([UPLOAD.id]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("never fails the caller when the attachment listing breaks", () => {
    const test = fixture({ rows: [UPLOAD], mounted: MOUNTED, failListing: true });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(test.ensure);

      expect(exit._tag).toBe("Success");
      expect(test.writes).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect(
    "creates the folder with an empty manifest and nothing else when there are no files",
    () => {
      const test = fixture({ rows: [], mounted: [] });

      return Effect.gen(function* () {
        yield* test.ensure;
        yield* test.ensure;

        expect(test.commands).toHaveLength(2);
        expect(test.commands[0]).toContain("mkdir -p -- '/reintersect/attachments'");
        expect(test.writes).toEqual([]);
        expect([...test.files.keys()]).toEqual(["/reintersect/attachments/manifest.json"]);
        expect(manifestOf(test.files)).toStrictEqual([]);
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect(
    "mirrors the initiating post's files and its replies' files before the conversation's own",
    () => {
      const test = fixture({
        rows: [UPLOAD],
        mounted: MOUNTED,
        postFiles: [
          { id: "postbrief01", fileName: "brief.pdf", location: "Post", locationId: "post-1" },
          { id: "replyspec01", fileName: "spec.pdf", location: "Comment", locationId: "comment-1" },
        ],
      });

      return Effect.gen(function* () {
        yield* test.ensure;

        expect(manifestOf(test.files).map((entry: { path: string }) => entry.path)).toEqual([
          "/reintersect/attachments/brief.pdf",
          "/reintersect/attachments/spec.pdf",
          "/reintersect/attachments/report.pdf",
        ]);
        expect(test.files.get("/reintersect/attachments/brief.pdf")).toEqual(
          new Uint8Array([4, 5, 6]),
        );
        expect(test.reads).toEqual(["org-1/files/postbrief01", "org-1/files/replyspec01"]);
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect("prunes removed attachments and their sidecars, then writes the manifest last", () => {
    const rows = [UPLOAD, COPIED];
    const test = fixture({ rows, mounted: MOUNTED });

    return Effect.gen(function* () {
      yield* test.ensure;
      rows.splice(0, 1);
      test.files.set("/reintersect/attachments/report.pdf.pages/01.jpg", new Uint8Array([9]));
      yield* test.ensure;

      expect(test.commands.at(-1)).toBe(
        "rm -rf -- '/reintersect/attachments/report.pdf' '/reintersect/attachments/report.pdf.txt' '/reintersect/attachments/report.pdf.pages' '/reintersect/attachments/report.pdf.thumbnail.jpg'",
      );
      expect([...test.files.keys()].filter((path) => path.includes("/report.pdf"))).toStrictEqual(
        [],
      );
      expect(test.files.has("/reintersect/attachments/notes.md")).toBe(true);
      expect(manifestOf(test.files).map((entry: { id: string }) => entry.id)).toEqual([COPIED.id]);
      expect(test.writes.slice(-2)).toStrictEqual([
        ["/reintersect/attachments/manifest.json"],
        ["/reintersect/attachments/.materialized.json"],
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("clears the folder when the last attachment is removed", () => {
    const rows = [UPLOAD];
    const test = fixture({ rows, mounted: MOUNTED });

    return Effect.gen(function* () {
      yield* test.ensure;
      rows.splice(0, 1);
      yield* test.ensure;

      expect(test.files.has("/reintersect/attachments/report.pdf")).toBe(false);
      expect(test.files.has("/reintersect/attachments/report.pdf.txt")).toBe(false);
      expect(manifestOf(test.files)).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("mirrors web references as text files and prunes them when they go", () => {
    const references: Array<ReferenceRow> = [
      {
        webPageId: "page-1",
        url: "https://example.com/pricing",
        title: "Pricing",
        version: 1,
        summaryShort: "Plans and prices.",
        sections: [{ label: "Pricing", text: "Pricing\nThe Team plan costs $96." }],
      },
    ];
    const test = fixture({ rows: [], mounted: [], references });

    return Effect.gen(function* () {
      yield* test.ensure;

      expect(test.files.get("/reintersect/references/Pricing.txt")).toBe(
        "# Pricing https://example.com/pricing\n\nPlans and prices.\n\n[section 1: Pricing]\nPricing\nThe Team plan costs $96.\n",
      );
      expect(manifestOf(test.files)).toStrictEqual([
        {
          kind: "reference",
          url: "https://example.com/pricing",
          title: "Pricing",
          textPath: "/reintersect/references/Pricing.txt",
          summaryShort: "Plans and prices.",
        },
      ]);

      references.splice(0, 1);
      yield* test.ensure;

      expect(test.files.has("/reintersect/references/Pricing.txt")).toBe(false);
      expect(manifestOf(test.files)).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("writes a Mux video's transcript and thumbnail and says it has no raw file", () => {
    const test = fixture({ rows: [VIDEO], mounted: [] });

    return Effect.gen(function* () {
      yield* test.ensure;

      expect(test.files.has("/reintersect/attachments/demo.mp4")).toBe(false);
      expect(test.files.get("/reintersect/attachments/demo.mp4.txt")).toBe(
        "# demo.mp4: Product demo\n\n[moment 0:00]\n[0:00] Welcome to the demo.\n",
      );
      expect(test.files.get("/reintersect/attachments/demo.mp4.thumbnail.jpg")).toEqual(
        new Uint8Array([4, 5, 6]),
      );
      expect(test.reads).toEqual(["org-1/thumbs/video1abcdef.jpg"]);
      expect(manifestOf(test.files)).toStrictEqual([
        {
          id: VIDEO.id,
          fileName: "demo.mp4",
          path: null,
          mimeType: "video/mp4",
          fileSize: 3,
          kind: "video",
          pageCount: null,
          renderedPageCount: 0,
          summaryShort: "Product demo",
          textPath: "/reintersect/attachments/demo.mp4.txt",
          video: {
            rawFile: false,
            durationMs: 83_000,
            transcript: "ready",
            thumbnailPath: "/reintersect/attachments/demo.mp4.thumbnail.jpg",
            note: expect.stringContaining(
              "no raw file for it and path is null. Its transcript, with [moment m:ss] markers, is at /reintersect/attachments/demo.mp4.txt.",
            ),
          },
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect(
    "lists a processing video and adds its transcript and thumbnail once they exist",
    () => {
      const rows = [PROCESSING_VIDEO];
      const test = fixture({ rows, mounted: [] });

      return Effect.gen(function* () {
        yield* test.ensure;

        expect(manifestOf(test.files)[0]).toMatchObject({
          path: null,
          textPath: null,
          video: {
            transcript: "processing",
            thumbnailPath: null,
            note: expect.stringContaining(
              "will appear at /reintersect/attachments/demo.mp4.txt on a later turn",
            ),
          },
        });
        expect(test.reads).toEqual([]);

        rows.splice(0, 1, VIDEO);
        yield* test.ensure;

        expect(test.files.has("/reintersect/attachments/demo.mp4.txt")).toBe(true);
        expect(test.files.has("/reintersect/attachments/demo.mp4.thumbnail.jpg")).toBe(true);
        expect(manifestOf(test.files)[0]).toMatchObject({
          textPath: "/reintersect/attachments/demo.mp4.txt",
          video: {
            transcript: "ready",
            thumbnailPath: "/reintersect/attachments/demo.mp4.thumbnail.jpg",
          },
        });

        const writes = test.writes.length;

        yield* test.ensure;

        expect(test.writes).toHaveLength(writes);
        expect(test.reads).toEqual(["org-1/thumbs/video1abcdef.jpg"]);
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect("says a video has no transcript and skips a thumbnail that is gone", () => {
    const test = fixture({
      rows: [
        {
          ...VIDEO,
          partCount: 0,
          video: { thumbnailKey: "org-1/thumbs/gone.jpg", transcriptStatus: "Failed" },
        },
      ],
      mounted: [],
      failingReads: ["org-1/thumbs/gone.jpg"],
    });

    return Effect.gen(function* () {
      yield* test.ensure;

      expect(test.files.has("/reintersect/attachments/demo.mp4.thumbnail.jpg")).toBe(false);
      expect(manifestOf(test.files)[0]).toMatchObject({
        textPath: null,
        video: {
          transcript: "unavailable",
          thumbnailPath: null,
          note: expect.stringContaining("It has no transcript."),
        },
      });
    }).pipe(Effect.provide(test.layer));
  });
});
