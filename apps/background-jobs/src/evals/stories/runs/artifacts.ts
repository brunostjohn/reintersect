import { FileSystem, Path } from "@effect/platform";
import { Clock, DateTime, Effect } from "effect";

export const STORY_EXPERIMENTS_DIRECTORY = "../../.claude/experiments";

export interface StoryArtifactDirectoryOptions {
  readonly suite: string;
  readonly part?: string;
}

export const storyArtifactDirectory = ({ suite, part }: StoryArtifactDirectoryOptions) =>
  Effect.map(Path.Path, (path) =>
    path.join(
      STORY_EXPERIMENTS_DIRECTORY,
      `stories-${suite}`,
      ...(part === undefined ? [] : [part]),
    ),
  );

export interface WriteStoryArtifactOptions {
  readonly suite: string;
  readonly name: string;
  readonly artifact: unknown;
}

export const writeStoryArtifact = Effect.fn("evals.stories.writeArtifact")(function* ({
  suite,
  name,
  artifact,
}: WriteStoryArtifactOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const directory = yield* storyArtifactDirectory({ suite });
  const artifactPath = path.join(directory, `${name}.json`);

  yield* fileSystem.makeDirectory(directory, { recursive: true });
  yield* fileSystem.writeFileString(artifactPath, JSON.stringify(artifact, null, 2));

  return artifactPath;
});

export const createdStamp = Effect.map(Clock.currentTimeMillis, (millis) => ({
  createdAt: DateTime.formatIso(DateTime.unsafeMake(millis)),
  stamp: String(millis),
}));
