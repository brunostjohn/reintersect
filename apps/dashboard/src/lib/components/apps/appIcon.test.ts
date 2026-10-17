import { describe, expect, it } from "vitest";
import { wrapApollo } from "$lib/utils";
import { appIconSources } from "./appIcon";

const ICON = "appIcons/app-1/code/icon.png";

describe("appIconSources", () => {
  it("adds the avatar ladder once the icon has been rendered", () => {
    const { iconUrl, iconSrcset } = appIconSources({ iconAssetId: ICON, iconTransformedAt: 1 });

    expect(iconUrl).toBe(wrapApollo(ICON));
    expect(iconSrcset?.split(", ").map((candidate) => candidate.split(" ")[1])).toEqual([
      "64w",
      "128w",
      "256w",
    ]);
    expect(iconSrcset).toContain(`${wrapApollo(ICON)}__v/w128.webp 128w`);
  });

  it("serves the original until the icon is rendered, and never ladders a remote icon", () => {
    expect(appIconSources({ iconAssetId: ICON, iconTransformedAt: null })).toEqual({
      iconUrl: wrapApollo(ICON),
      iconSrcset: undefined,
    });
    expect(
      appIconSources({ iconAssetId: "https://example.com/icon.png", iconTransformedAt: 1 })
        .iconSrcset,
    ).toBeUndefined();
    expect(appIconSources({})).toEqual({ iconUrl: undefined, iconSrcset: undefined });
  });
});
