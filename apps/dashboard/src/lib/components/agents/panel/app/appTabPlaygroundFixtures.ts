import type { IntegrationBlockPreview } from "@reintersect/backend/client";
import type { QueryClient } from "@tanstack/svelte-query";
import type { StoryApp } from "./appTabStoryFixtures";
import { Either } from "effect";
import { STORY_DEV_PREVIEW } from "$lib/components/apps/playground/devStoryFixtures";
import {
  parsePlaygroundProps,
  playgroundFixtureOf,
} from "$lib/components/apps/playground/playgroundProps";
import { playgroundPreviewKey } from "$lib/components/apps/playground/playgroundQueries";
import { storyInstallId } from "./appTabStoryFixtures";

export interface SeedStoryPlaygroundOptions {
  readonly queryClient: QueryClient;
  readonly app: StoryApp;
  readonly preview?: IntegrationBlockPreview;
}

export const seedStoryPlayground = ({
  queryClient,
  app,
  preview = STORY_DEV_PREVIEW,
}: SeedStoryPlaygroundOptions) => {
  for (const block of app.manifest.blocks) {
    Either.map(parsePlaygroundProps(playgroundFixtureOf(block.props).draft), ({ json }) =>
      queryClient.setQueryData(
        playgroundPreviewKey(storyInstallId(app), block.type, json),
        preview,
      ),
    );
  }
};

export const storyPreviewForVersion = (versionNumber: number): IntegrationBlockPreview => ({
  ...STORY_DEV_PREVIEW,
  revision: versionNumber,
  summary: `Ship web 42${versionNumber} to production? 2 go, 1 no`,
  treeText: `Ship web 42${versionNumber} to production?\nVote: Go, No\nDecide`,
});
