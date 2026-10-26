import { describe, expect, it } from "vitest";
import { appendFormFile, pathlessBlob } from "./uploadBody";

const file = new File(["memo bytes"], "Voice memo.m4a", { type: "audio/mp4" });

describe("pathlessBlob", () => {
  it("keeps the bytes and type", async () => {
    const blob = pathlessBlob(file);

    expect(blob).toMatchObject({ type: "audio/mp4", size: file.size });
    expect(await blob.text()).toBe("memo bytes");
  });
});

describe("appendFormFile", () => {
  it("keeps the bytes and type under the given name", async () => {
    const payload = new FormData();

    appendFormFile(payload, { field: "file", file, fileName: "voice-memo.m4a" });

    const sent = payload.get("file");

    expect(sent).toMatchObject({ name: "voice-memo.m4a", type: "audio/mp4", size: file.size });
    expect(await new Response(sent).text()).toBe("memo bytes");
  });
});
