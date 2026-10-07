import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { storedCommandText } from "./storedCommandPreview";
import { reducedDetailPart, STORED_OUTPUT_PARTS } from "./storedOutputFixtures";

const LOG_LINE = "✓ src/lib/retry.test.ts > spreads each delay by up to 20% (3 ms)\n";

const storedPreviewOf = (part: unknown) =>
  (reducedDetailPart(part) as unknown as { readonly output: { readonly preview: string } }).output
    .preview;

describe("storedCommandText", () => {
  it("reads the start of a command's stdout from its stored preview", () => {
    const text = Option.getOrThrow(
      storedCommandText(storedPreviewOf(STORED_OUTPUT_PARTS.harnessCommand)),
    );

    expect(text.startsWith(`${LOG_LINE}${LOG_LINE}`)).toBe(true);
    expect(text.endsWith("…")).toBe(true);
    expect(text).not.toContain("\\n");
  });

  it("joins stdout and stderr the way the terminal does", () => {
    expect(
      storedCommandText(
        JSON.stringify({ stdout: "ok\n", stderr: "warn: slow", interrupted: false }),
      ),
    ).toEqual(Option.some("ok\n\nwarn: slow"));
  });

  it("reads a Codex command's output field", () => {
    expect(
      storedCommandText(JSON.stringify({ status: "completed", exitCode: 0, output: "done\n" })),
    ).toEqual(Option.some("done\n"));
  });

  it("drops an escape the preview cut in half and marks the cut", () => {
    expect(storedCommandText('{"stdout":"line one\\nline two\\…')).toEqual(
      Option.some("line one\nline two…"),
    );
    expect(storedCommandText('{"stdout":"tab\\there \\u00e9\\u00')).toEqual(
      Option.some("tab\there é…"),
    );
  });

  it("has nothing to show without command text", () => {
    expect(storedCommandText('{"exitCode":0,"status":"completed"}')).toEqual(Option.none());
    expect(storedCommandText('{"stdout":"","stderr":""}')).toEqual(Option.none());
    expect(storedCommandText("Request timed out.")).toEqual(Option.none());
  });
});
