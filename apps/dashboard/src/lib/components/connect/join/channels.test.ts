import type { SlackInstallChannel } from "./types";
import { describe, expect, it } from "vitest";
import { pickerChannels } from "./channels";

const channel = (
  name: string,
  overrides: Partial<SlackInstallChannel> = {},
): SlackInstallChannel => ({
  id: `C${name.toUpperCase()}`,
  name,
  isPrivate: false,
  isMember: false,
  ...overrides,
});

const CHANNELS = [
  channel("random"),
  channel("rocicorp-shared", { isMember: true }),
  channel("General"),
  channel("vendor-ops", { isMember: true, isPrivate: true }),
];

describe("pickerChannels", () => {
  it("lists channels the app is already in first, then by name", () => {
    expect(pickerChannels(CHANNELS, "").map(({ name }) => name)).toStrictEqual([
      "rocicorp-shared",
      "vendor-ops",
      "General",
      "random",
    ]);
  });

  it("filters case-insensitively and ignores a leading hash", () => {
    expect(pickerChannels(CHANNELS, "  #GEN ").map(({ name }) => name)).toStrictEqual(["General"]);
  });

  it("returns nothing when no channel matches", () => {
    expect(pickerChannels(CHANNELS, "billing")).toStrictEqual([]);
  });
});
