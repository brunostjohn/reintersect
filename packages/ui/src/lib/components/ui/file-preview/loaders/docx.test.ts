import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Effect, Exit } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilePreviewRenderError } from "#lib/components/ui/file-preview/errors.js";
import { clearDocxContainers, renderDocx } from "./docx.ts";

const fixture = () =>
  new Uint8Array(readFileSync(join(import.meta.dirname, "..", "fixtures", "sample.docx")));

const containers = () => ({
  body: document.createElement("div"),
  style: document.createElement("div"),
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("renderDocx", () => {
  it("renders the fixture into at least one page", async () => {
    const { body, style } = containers();

    await Effect.runPromise(renderDocx({ bytes: fixture(), body, style }));

    expect(body.querySelectorAll("section").length).toBeGreaterThan(0);
    expect(body.textContent).not.toBe("");
    expect(style.querySelector("style")).not.toBeNull();
  });

  it("fails with a render error on bytes that are not a document", async () => {
    const { body, style } = containers();

    const exit = await Effect.runPromiseExit(
      renderDocx({ bytes: new Uint8Array([1, 2, 3]), body, style }),
    );

    expect(exit).toEqual(Exit.fail(new FilePreviewRenderError()));
  });
});

describe("clearDocxContainers", () => {
  it("empties both containers after a render", async () => {
    const { body, style } = containers();
    await Effect.runPromise(renderDocx({ bytes: fixture(), body, style }));

    clearDocxContainers({ body, style });

    expect(body.childNodes).toHaveLength(0);
    expect(style.childNodes).toHaveLength(0);
  });

  it("revokes blob urls held by images and styles", () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const { body, style } = containers();
    body.innerHTML = '<img src="blob:image-1"><img src="https://example.com/a.png">';
    style.innerHTML = "<style>@font-face { src: url(blob:font-1) }</style>";

    clearDocxContainers({ body, style });

    expect(revoke.mock.calls).toEqual([["blob:image-1"], ["blob:font-1"]]);
  });
});
