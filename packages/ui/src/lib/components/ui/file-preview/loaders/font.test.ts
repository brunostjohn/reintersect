import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect, Exit } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FilePreviewDecodeError } from "#lib/components/ui/file-preview/errors.js";
import { loadFont } from "./font.ts";

const fontSet = { add: vi.fn(), delete: vi.fn() };

class FakeFontFace {
  constructor(
    readonly family: string,
    readonly source: ArrayBuffer,
  ) {}

  load() {
    return Promise.resolve(this);
  }
}

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "sample.ttf");

const fixtureBytes = () => new Uint8Array(readFileSync(fixturePath));

beforeEach(() => {
  vi.stubGlobal("FontFace", FakeFontFace);
  Object.defineProperty(document, "fonts", { value: fontSet, configurable: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  fontSet.add.mockReset();
  fontSet.delete.mockReset();
});

describe("loadFont", () => {
  it("reads metadata and registers the face for the scope", async () => {
    const preview = await Effect.runPromise(
      Effect.scoped(
        loadFont({ bytes: fixtureBytes(), id: "file-1" }).pipe(
          Effect.tap(() => Effect.sync(() => expect(fontSet.add).toHaveBeenCalledOnce())),
        ),
      ),
    );

    expect(preview.familyName).not.toBe("");
    expect(preview.family).toBe("rei-preview-file-1");
    expect(fontSet.add.mock.calls[0]?.[0]).toBeInstanceOf(FakeFontFace);
    expect(fontSet.delete).toHaveBeenCalledWith(fontSet.add.mock.calls[0]?.[0]);
  });

  it("fails with a decode error for bytes that are not a font", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.scoped(loadFont({ bytes: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), id: "file-2" })),
    );

    expect(exit).toStrictEqual(Exit.fail(new FilePreviewDecodeError()));
    expect(fontSet.add).not.toHaveBeenCalled();
  });
});
