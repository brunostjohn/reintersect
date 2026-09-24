import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  decodeRepositorySetupProgress,
  encodeRepositorySetupProgress,
} from "./repositorySetupProgress";

describe("repository setup progress", () => {
  it("round-trips the steps a setup task publishes while it runs", () => {
    const encoded = encodeRepositorySetupProgress({
      durationMilliseconds: 41_900,
      steps: [
        { command: "corepack enable", state: "completed", durationMilliseconds: 1200 },
        { command: "pnpm install", state: "running" },
      ],
    });

    expect(decodeRepositorySetupProgress(encoded)).toStrictEqual(
      Option.some({
        kind: "repositorySetupProgress",
        version: 1,
        durationMilliseconds: 41_900,
        steps: [
          { command: "corepack enable", state: "completed", durationMilliseconds: 1200 },
          { command: "pnpm install", state: "running" },
        ],
      }),
    );
  });

  it("excerpts an overlong command", () => {
    const encoded = encodeRepositorySetupProgress({
      durationMilliseconds: 10,
      steps: [{ command: "echo ".repeat(200), state: "running" }],
    });

    expect(
      Option.getOrThrow(decodeRepositorySetupProgress(encoded)).steps[0]?.command,
    ).toHaveLength(200);
  });

  it("rejects a prose summary, a foreign document, and an absent summary", () => {
    expect(decodeRepositorySetupProgress('Setup failed at step "pnpm install".')).toStrictEqual(
      Option.none(),
    );
    expect(decodeRepositorySetupProgress('{"kind":"other","version":1}')).toStrictEqual(
      Option.none(),
    );
    expect(decodeRepositorySetupProgress("{not json")).toStrictEqual(Option.none());
    expect(decodeRepositorySetupProgress(null)).toStrictEqual(Option.none());
    expect(decodeRepositorySetupProgress(undefined)).toStrictEqual(Option.none());
  });
});
