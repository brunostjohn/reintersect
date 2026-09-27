import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { loadAttachmentText } from "#services/codingWorkspaceAttachmentText";

interface PartRow {
  readonly kind: "Page" | "Segment";
  readonly label: string;
  readonly text: string;
}

const prismaLayer = (parts: ReadonlyArray<PartRow>, summaryShort: string) =>
  Layer.succeed(PrismaService, {
    fileUpload: { findUnique: () => Effect.succeed({ derivative: { summaryShort } }) },
    fileUploadPart: { findMany: () => Effect.succeed(parts) },
  } as never);

describe("loadAttachmentText", () => {
  it.effect("marks a video's transcript segments as moments", () =>
    Effect.gen(function* () {
      const text = yield* loadAttachmentText({ id: "file-1", fileName: "demo.mp4" });

      expect(text).toStrictEqual(
        Option.some(
          "# demo.mp4: A product demo.\n\n[moment 0:00]\n[0:00] Welcome.\n\n[moment 1:00]\n[1:00] Billing.\n",
        ),
      );
    }).pipe(
      Effect.provide(
        prismaLayer(
          [
            { kind: "Segment", label: "0:00", text: "[0:00] Welcome." },
            { kind: "Segment", label: "1:00", text: "[1:00] Billing." },
          ],
          "A product demo.",
        ),
      ),
    ),
  );

  it.effect("keeps page markers for documents", () =>
    Effect.gen(function* () {
      const text = yield* loadAttachmentText({ id: "file-2", fileName: "report.pdf" });

      expect(text).toStrictEqual(Option.some("[page 1]\nIntro.\n"));
    }).pipe(Effect.provide(prismaLayer([{ kind: "Page", label: "1", text: "Intro." }], ""))),
  );

  it.effect("returns nothing for a file without parts", () =>
    Effect.gen(function* () {
      const text = yield* loadAttachmentText({ id: "file-3", fileName: "clip.mp4" });

      expect(Option.isNone(text)).toBe(true);
    }).pipe(Effect.provide(prismaLayer([], "A clip."))),
  );
});
