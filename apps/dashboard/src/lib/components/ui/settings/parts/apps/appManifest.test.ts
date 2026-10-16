import type { AppVersion } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { appManifestSummary, currentAppVersion, missingRequiredEnv } from "./appManifest";
import { STORY_VERSIONS } from "./storyApps";

const versions = STORY_VERSIONS as unknown as ReadonlyArray<AppVersion>;

describe("currentAppVersion", () => {
  it("prefers the published version, then the newest one", () => {
    expect(Option.map(currentAppVersion(versions), ({ number }) => number)).toEqual(Option.some(3));
    expect(
      Option.map(
        currentAppVersion(versions.filter(({ status }) => status !== "Published")),
        ({ number }) => number,
      ),
    ).toEqual(Option.some(4));
    expect(currentAppVersion([])).toEqual(Option.none());
  });
});

describe("appManifestSummary", () => {
  it("summarizes a manifest and lists required variables an environment lacks", () => {
    const summary = Option.getOrThrow(
      Option.flatMap(currentAppVersion(versions), appManifestSummary),
    );

    expect(summary.scopes).toContain("blocks:write");
    expect(missingRequiredEnv(summary, new Set(["VERCEL_TOKEN"])).map(({ key }) => key)).toEqual([
      "SLACK_WEBHOOK_URL",
    ]);
  });

  it("returns nothing for a manifest it can't read", () => {
    const [first] = versions;

    if (first === undefined) throw new Error("missing fixture");

    expect(appManifestSummary({ ...first, manifest: { blocks: "soon" } })).toEqual(Option.none());
  });
});
