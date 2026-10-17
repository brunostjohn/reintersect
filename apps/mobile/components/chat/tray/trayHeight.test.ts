/// <reference types="jest" />

import { fileItem, photoItem, trayView, videoItem } from "./trayFixtures";
import { trayHeight } from "./trayHeight";

const PHONE_CONTENT = 314;
const GAP = 6;
const FILE_CARD = 137;

describe("trayHeight", () => {
  it("has no height without attachments", () => {
    expect(trayHeight([], PHONE_CONTENT)).toBe(0);
  });

  it("sizes a single photo by its aspect ratio across the content width", () => {
    expect(trayHeight([photoItem("p1")], PHONE_CONTENT)).toBeCloseTo(235.5);
  });

  it("caps a tall single photo at the single-frame height", () => {
    const portrait = {
      kind: "media" as const,
      view: trayView({ fileUploadId: "p1", mimeType: "image/jpeg", width: 600, height: 1200 }),
    };

    expect(trayHeight([portrait], PHONE_CONTENT)).toBeCloseTo(320);
  });

  it("lays two photos out as a 2:1 album", () => {
    expect(trayHeight([photoItem("p1"), photoItem("p2")], PHONE_CONTENT)).toBeCloseTo(157);
  });

  it("sizes a video by its frame", () => {
    expect(trayHeight([videoItem("v1")], PHONE_CONTENT)).toBeCloseTo(176.625);
  });

  it("puts files two to a row as preview cards", () => {
    const files = [
      fileItem({ fileUploadId: "f1" }),
      fileItem({ fileUploadId: "f2" }),
      fileItem({ fileUploadId: "f3" }),
    ];

    expect(trayHeight([fileItem({ fileUploadId: "f1" })], PHONE_CONTENT)).toBeCloseTo(FILE_CARD);
    expect(trayHeight(files, PHONE_CONTENT)).toBeCloseTo(2 * FILE_CARD + GAP);
  });

  it("stacks the album, videos and file rows with the tray gap between them", () => {
    const items = [photoItem("p1"), videoItem("v1"), fileItem({ fileUploadId: "f1" })];

    expect(trayHeight(items, PHONE_CONTENT)).toBeCloseTo(235.5 + 176.625 + FILE_CARD + 2 * GAP);
  });

  it("never grows wider than the tray's maximum width", () => {
    expect(trayHeight([photoItem("p1"), photoItem("p2")], 900)).toBeCloseTo(224);
  });
});
