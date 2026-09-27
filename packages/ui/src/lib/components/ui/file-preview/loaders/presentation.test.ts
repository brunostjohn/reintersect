import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import { FilePreviewDecodeError } from "#lib/components/ui/file-preview/errors.js";
import { loadPresentation, mountPresentationSlide } from "./presentation.ts";

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "sample.pptx");

describe("loadPresentation", () => {
  it("parses the fixture deck with its slide count and native size", async () => {
    const deck = await Effect.runPromise(
      loadPresentation(new Uint8Array(readFileSync(fixturePath))),
    );

    expect(deck.slideCount).toBe(2);
    expect(deck.width).toBeGreaterThan(0);
    expect(deck.height).toBeGreaterThan(0);
  });

  it("mounts a slide into the host and removes it on dispose", async () => {
    const deck = await Effect.runPromise(
      loadPresentation(new Uint8Array(readFileSync(fixturePath))),
    );
    const host = document.createElement("div");

    const dispose = mountPresentationSlide({ deck, index: 0 })(host);
    expect(host.childElementCount).toBe(1);

    dispose();
    expect(host.childElementCount).toBe(0);
  });

  it("keeps a slide's text after the renderer re-measures it in a connected host", async () => {
    const deck = await Effect.runPromise(
      loadPresentation(new Uint8Array(readFileSync(fixturePath))),
    );
    const host = document.createElement("div");
    document.body.append(host);

    const dispose = mountPresentationSlide({ deck, index: 0 })(host);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(host.textContent).toContain("Reintersect sample slide 1");
    dispose();
    host.remove();
  });

  it("fails garbage bytes with a decode error", async () => {
    const exit = await Effect.runPromiseExit(loadPresentation(new Uint8Array([1, 2, 3, 4, 5])));

    expect(exit).toStrictEqual(Exit.fail(new FilePreviewDecodeError()));
  });
});
