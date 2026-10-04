import { describe, expect, it } from "vitest";
import {
  DISCORD_EXPORT_COMMAND,
  DISCORD_EXPORT_COMMAND_TOKENS,
  DISCORD_EXPORT_PROSE_FLAGS,
} from "./discordExportCommand";

describe("DISCORD_EXPORT_COMMAND_TOKENS", () => {
  it("keeps placeholders whole so the command only wraps between tokens", () => {
    expect(DISCORD_EXPORT_COMMAND_TOKENS).toContain("<server id>");
    expect(DISCORD_EXPORT_COMMAND_TOKENS).toContain("--markdown");
    expect(DISCORD_EXPORT_COMMAND_TOKENS.join(" ")).toBe(DISCORD_EXPORT_COMMAND);
  });
});

describe("DISCORD_EXPORT_PROSE_FLAGS", () => {
  it("splits the flags out of a sentence", () => {
    expect(
      "Export again with --markdown false, then upload.".split(DISCORD_EXPORT_PROSE_FLAGS),
    ).toEqual(["Export again with ", "--markdown false", ", then upload."]);
  });
});
