import { describe, expect, it } from "@effect/vitest";
import {
  MAX_REPOSITORY_RENAMES_PER_SWEEP,
  planRepositoryAvailability,
  planRepositoryRenames,
} from "./repositoryAvailability";

const REPOSITORIES = [
  { repositoryId: "1", fullName: "reintersect/reintersect" },
  { repositoryId: "2", fullName: "reintersect/docs" },
];

describe("planRepositoryAvailability", () => {
  it("flips rows whose repository left the installation and back on reconnect", () => {
    const plan = planRepositoryAvailability({
      repositories: REPOSITORIES,
      rows: [
        { id: "memory-1", repositoryId: "1", repositoryAvailable: true },
        { id: "memory-2", repositoryId: "3", repositoryAvailable: true },
        { id: "memory-3", repositoryId: "2", repositoryAvailable: false },
        { id: "memory-4", repositoryId: "3", repositoryAvailable: false },
      ],
    });

    expect(plan.availableRepositoryIds).toEqual(["1", "2"]);
    expect(plan.unavailableRepositoryIds).toEqual(["3"]);
    expect(plan.changedRowIds).toEqual(["memory-2", "memory-3"]);
  });

  it("reports no change when every row already matches the installation", () => {
    const plan = planRepositoryAvailability({
      repositories: REPOSITORIES,
      rows: [
        { id: "memory-1", repositoryId: "1", repositoryAvailable: true },
        { id: "memory-2", repositoryId: "9", repositoryAvailable: false },
      ],
    });

    expect(plan.changedRowIds).toEqual([]);
    expect(plan.availableRepositoryIds).toEqual(["1"]);
    expect(plan.unavailableRepositoryIds).toEqual(["9"]);
  });

  it("ignores rows without a repository id", () => {
    const plan = planRepositoryAvailability({
      repositories: REPOSITORIES,
      rows: [{ id: "memory-1", repositoryId: null, repositoryAvailable: false }],
    });

    expect(plan).toEqual({
      availableRepositoryIds: [],
      unavailableRepositoryIds: [],
      changedRowIds: [],
    });
  });

  it("marks everything unavailable when the installation lists nothing", () => {
    const plan = planRepositoryAvailability({
      repositories: [],
      rows: [{ id: "memory-1", repositoryId: "1", repositoryAvailable: true }],
    });

    expect(plan.unavailableRepositoryIds).toEqual(["1"]);
    expect(plan.changedRowIds).toEqual(["memory-1"]);
  });
});

describe("planRepositoryRenames", () => {
  it("refreshes only the labels that drifted", () => {
    const plan = planRepositoryRenames({
      repositories: REPOSITORIES,
      rows: [
        { id: "memory-1", repositoryId: "1", repositoryFullName: "reintersect/reintersect" },
        { id: "memory-2", repositoryId: "2", repositoryFullName: "reintersect/handbook" },
        { id: "memory-3", repositoryId: "2", repositoryFullName: "reintersect/handbook" },
        { id: "memory-4", repositoryId: "3", repositoryFullName: "reintersect/gone" },
      ],
    });

    expect(plan.renames).toEqual([{ repositoryId: "2", repositoryFullName: "reintersect/docs" }]);
    expect(plan.changedRowIds).toEqual(["memory-2", "memory-3"]);
  });

  it("names a repository whose label was never stored", () => {
    const plan = planRepositoryRenames({
      repositories: REPOSITORIES,
      rows: [{ id: "memory-1", repositoryId: "1", repositoryFullName: null }],
    });

    expect(plan.renames).toEqual([
      { repositoryId: "1", repositoryFullName: "reintersect/reintersect" },
    ]);
    expect(plan.changedRowIds).toEqual(["memory-1"]);
  });

  it("bounds the number of renames per sweep", () => {
    const repositories = Array.from(
      { length: MAX_REPOSITORY_RENAMES_PER_SWEEP + 5 },
      (_, index) => ({
        repositoryId: String(index),
        fullName: `reintersect/repo-${index}`,
      }),
    );
    const plan = planRepositoryRenames({
      repositories,
      rows: repositories.map(({ repositoryId }) => ({
        id: `memory-${repositoryId}`,
        repositoryId,
        repositoryFullName: null,
      })),
    });

    expect(plan.renames).toHaveLength(MAX_REPOSITORY_RENAMES_PER_SWEEP);
    expect(plan.changedRowIds).toHaveLength(MAX_REPOSITORY_RENAMES_PER_SWEEP);
  });
});
