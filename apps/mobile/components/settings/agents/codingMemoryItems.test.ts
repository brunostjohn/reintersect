/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { codingMemoryItems, personalCodingRows, workspaceCodingRows } from "./codingMemoryItems";

const session = (id: string) => ({ id });
const repository = (repositoryId: string) => ({ repositoryId });
const repositories = (count: number) =>
  Array.from({ length: count }, (_, index) => repository(`repo-${index}`));

describe("personalCodingRows", () => {
  it("lists sessions even when a refresh failed", () => {
    expect(
      personalCodingRows({ failed: true, loading: false, sessions: [session("a")] }).map(
        (row) => row.kind,
      ),
    ).toEqual(["session"]);
  });

  it("prefers the failure over the spinner when nothing has loaded", () => {
    expect(personalCodingRows({ failed: true, loading: true, sessions: [] })).toEqual([
      { kind: "failed", key: "failed" },
    ]);
  });

  it("shows the spinner, then the empty note", () => {
    expect(personalCodingRows({ failed: false, loading: true, sessions: [] })[0]?.kind).toBe(
      "loading",
    );
    expect(personalCodingRows({ failed: false, loading: false, sessions: [] })[0]?.kind).toBe(
      "sessionsEmpty",
    );
  });
});

describe("workspaceCodingRows", () => {
  const options = { failed: false, loaded: true, showAll: false, previewLimit: 3 };

  it("previews the first repositories and offers the rest", () => {
    const rows = workspaceCodingRows({ ...options, repositories: repositories(5) });

    expect(rows.map((row) => row.key)).toEqual(["repo-0", "repo-1", "repo-2", "toggle"]);
    expect(rows.at(-1)).toEqual({ kind: "toggle", key: "toggle", showAll: false, remaining: 2 });
  });

  it("shows every repository once expanded and keeps the toggle to collapse", () => {
    const rows = workspaceCodingRows({ ...options, showAll: true, repositories: repositories(5) });

    expect(rows).toHaveLength(6);
    expect(rows.at(-1)).toEqual({ kind: "toggle", key: "toggle", showAll: true, remaining: 2 });
  });

  it("drops the toggle when everything fits", () => {
    expect(
      workspaceCodingRows({ ...options, repositories: repositories(3) }).map((row) => row.kind),
    ).toEqual(["repository", "repository", "repository"]);
  });

  it("covers failure, loading and empty states", () => {
    expect(workspaceCodingRows({ ...options, failed: true, repositories: [] })[0]?.kind).toBe(
      "failed",
    );
    expect(workspaceCodingRows({ ...options, loaded: false, repositories: [] })[0]?.kind).toBe(
      "loading",
    );
    expect(workspaceCodingRows({ ...options, repositories: [] })[0]?.kind).toBe(
      "repositoriesEmpty",
    );
  });
});

describe("codingMemoryItems", () => {
  it("wraps the rows in one card under the coding heading", () => {
    const items = codingMemoryItems({
      header: "Coding",
      footer: "Across 2 repositories",
      rows: personalCodingRows({
        failed: false,
        loading: false,
        sessions: [session("a"), session("b")],
      }),
    });

    expect(items.map((item) => item.kind)).toEqual(["header", "row", "row", "footer"]);
    expect(items.flatMap((item) => (item.kind === "row" ? [item.edge] : []))).toEqual([
      "first",
      "last",
    ]);
  });
});
