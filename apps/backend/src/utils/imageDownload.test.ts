import { describe, expect, it } from "@effect/vitest";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { Option } from "effect";
import { jpegDownloadRung, jpegFileName } from "#utils/imageDownload";

const ORG_ID = "org_1";

const imageRow = (overrides: Partial<Parameters<typeof jpegDownloadRung>[0]["file"]> = {}) => ({
  id: "file_1",
  fileName: "photo.png",
  mimeType: "image/png",
  width: 3000,
  imageAnimated: false,
  transformStatus: "Completed" as const,
  transformRevision: LADDER_REVISION,
  ...overrides,
});

describe("jpegDownloadRung", () => {
  it("selects the largest jpeg rung for a current transformed image", () => {
    expect(jpegDownloadRung({ file: imageRow(), orgId: ORG_ID, variant: "jpeg" })).toEqual(
      Option.some({
        key: `${ORG_ID}/variants/file_1/w2560.jpeg`,
        fileName: "photo.jpg",
        mimeType: "image/jpeg",
      }),
    );
  });

  it("uses the source width when the image is narrower than the download cap", () => {
    const rung = jpegDownloadRung({
      file: imageRow({ width: 1200 }),
      orgId: ORG_ID,
      variant: "jpeg",
    });

    expect(Option.map(rung, ({ key }) => key)).toEqual(
      Option.some(`${ORG_ID}/variants/file_1/w1200.jpeg`),
    );
  });

  it("keeps the original without a requested variant", () => {
    expect(jpegDownloadRung({ file: imageRow(), orgId: ORG_ID, variant: undefined })).toEqual(
      Option.none(),
    );
  });

  it("keeps the original while the transform is pending", () => {
    const file = imageRow({ transformStatus: "Pending", width: null });

    expect(jpegDownloadRung({ file, orgId: ORG_ID, variant: "jpeg" })).toEqual(Option.none());
  });

  it("keeps the original for an older ladder revision", () => {
    const file = imageRow({ transformRevision: LADDER_REVISION - 1 });

    expect(jpegDownloadRung({ file, orgId: ORG_ID, variant: "jpeg" })).toEqual(Option.none());
  });

  it("keeps the original for a non-raster file", () => {
    const file = imageRow({ fileName: "report.pdf", mimeType: "application/pdf" });

    expect(jpegDownloadRung({ file, orgId: ORG_ID, variant: "jpeg" })).toEqual(Option.none());
  });

  it("keeps the original for an animated image", () => {
    const file = imageRow({ mimeType: "image/gif", imageAnimated: true });

    expect(jpegDownloadRung({ file, orgId: ORG_ID, variant: "jpeg" })).toEqual(Option.none());
  });
});

describe("jpegFileName", () => {
  it.each([
    ["photo.png", "photo.jpg"],
    ["archive.v2.webp", "archive.v2.jpg"],
    ["scan", "scan.jpg"],
    [".hidden", ".hidden.jpg"],
  ])("renames %s to %s", (fileName, expected) => {
    expect(jpegFileName(fileName)).toBe(expected);
  });
});
