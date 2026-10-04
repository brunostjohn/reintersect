import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { storyDiscordImportRow } from "$lib/components/chatImport/discord/story/discordConnectStoryFixtures";
import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";
import {
  clampDiscordStep,
  DISCORD_ARCHIVE_STEPS,
  DISCORD_BOT_STEPS,
  discordResumeStep,
  discordRowOf,
  discordSegmentPosition,
  discordSegments,
  discordSteps,
  nextDiscordStep,
  parseDiscordStep,
  previousDiscordStep,
  slackImportInProgress,
} from "./discordWizardSteps";

describe("discordSteps", () => {
  it("asks bot imports to announce and skips it for archives", () => {
    expect(discordSteps("oauth")).toBe(DISCORD_BOT_STEPS);
    expect(discordSteps("export")).toBe(DISCORD_ARCHIVE_STEPS);
    expect(DISCORD_ARCHIVE_STEPS).not.toContain("announce");
  });

  it("labels one segment per step before done", () => {
    expect(discordSegments("oauth").map(({ step }) => step)).toEqual([
      "connect",
      "circles",
      "people",
      "announce",
      "extras",
      "export",
    ]);
    expect(discordSegments("export")).toHaveLength(5);
  });

  it("fills the rail at done", () => {
    const segments = discordSegments("export");

    expect(discordSegmentPosition(segments, "extras")).toBe(3);
    expect(discordSegmentPosition(segments, "done")).toBe(4);
  });
});

describe("Discord step navigation", () => {
  it("parses only steps the source has", () => {
    expect(parseDiscordStep(DISCORD_BOT_STEPS, "announce")).toEqual(Option.some("announce"));
    expect(parseDiscordStep(DISCORD_ARCHIVE_STEPS, "announce")).toEqual(Option.none());
    expect(parseDiscordStep(DISCORD_BOT_STEPS, null)).toEqual(Option.none());
  });

  it("never lets the URL run ahead of the import", () => {
    const steps = DISCORD_BOT_STEPS;

    expect(clampDiscordStep({ steps, requested: Option.some("extras"), rowStep: "people" })).toBe(
      "people",
    );
    expect(clampDiscordStep({ steps, requested: Option.some("circles"), rowStep: "people" })).toBe(
      "circles",
    );
    expect(clampDiscordStep({ steps, requested: Option.none(), rowStep: "announce" })).toBe(
      "announce",
    );
  });

  it("moves around the announce step for archives", () => {
    expect(nextDiscordStep(DISCORD_ARCHIVE_STEPS, "people")).toEqual(Option.some("extras"));
    expect(previousDiscordStep(DISCORD_ARCHIVE_STEPS, "extras")).toEqual(Option.some("people"));
    expect(nextDiscordStep(DISCORD_BOT_STEPS, "people")).toEqual(Option.some("announce"));
    expect(previousDiscordStep(DISCORD_BOT_STEPS, "connect")).toEqual(Option.none());
  });
});

describe("discordResumeStep", () => {
  it("starts at connect without an import", () => {
    expect(discordResumeStep(null)).toBe("connect");
    expect(discordResumeStep(undefined)).toBe("connect");
  });

  it("returns to circles when creating them failed", () => {
    expect(
      discordResumeStep(
        storyDiscordImportRow({ wizardStep: "people", status: "failed", failedStage: "circles" }),
      ),
    ).toBe("circles");
  });

  it("skips announce for an archive that lands there", () => {
    expect(
      discordResumeStep(storyDiscordImportRow({ source: "export", wizardStep: "announce" })),
    ).toBe("extras");
    expect(discordResumeStep(storyDiscordImportRow({ wizardStep: "announce" }))).toBe("announce");
  });
});

describe("provider guards", () => {
  it("ignores a Slack import in the Discord wizard", () => {
    const discord = storyDiscordImportRow();

    expect(discordRowOf(storyImportRow())).toBeNull();
    expect(discordRowOf(discord)).toBe(discord);
    expect(discordRowOf(undefined)).toBeUndefined();
    expect(discordRowOf(null)).toBeNull();
  });

  it("blocks Discord while a Slack import is past connect", () => {
    expect(slackImportInProgress(storyImportRow({ wizardStep: "people" }))).toBe(true);
    expect(slackImportInProgress(storyImportRow({ wizardStep: "connect" }))).toBe(false);
    expect(slackImportInProgress(storyImportRow({ wizardStep: "done", status: "completed" }))).toBe(
      false,
    );
    expect(slackImportInProgress(storyDiscordImportRow({ wizardStep: "people" }))).toBe(false);
    expect(slackImportInProgress(null)).toBe(false);
  });
});
