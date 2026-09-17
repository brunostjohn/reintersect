import { describe, expect, it } from "vitest";
import { parseEvalFlags } from "#evals/flags";

describe("parseEvalFlags", () => {
  it("keeps positionals in order and reads key value flags", () => {
    const parsed = parseEvalFlags(["fixtures", "--out=runs/campaign", "matrix.json"]);

    expect(parsed.positionals).toEqual(["fixtures", "matrix.json"]);
    expect(parsed.flags.get("out")).toBe("runs/campaign");
  });

  it("reads a bare flag as true", () => {
    const parsed = parseEvalFlags(["--graded", "fixtures"]);

    expect(parsed.flags.get("graded")).toBe("true");
    expect(parsed.positionals).toEqual(["fixtures"]);
  });

  it("keeps an empty value empty so a caller can reject it", () => {
    const parsed = parseEvalFlags(["--out="]);

    expect(parsed.flags.get("out")).toBe("");
  });

  it("keeps everything after the first equals sign in the value", () => {
    const parsed = parseEvalFlags(["--catalog=/tmp/models=2026.json"]);

    expect(parsed.flags.get("catalog")).toBe("/tmp/models=2026.json");
  });

  it("returns no flags for a plain path list", () => {
    const parsed = parseEvalFlags(["src/evals/memory/fixtures/extraction", "3"]);

    expect(parsed.flags.size).toBe(0);
    expect(parsed.positionals).toEqual(["src/evals/memory/fixtures/extraction", "3"]);
  });
});
