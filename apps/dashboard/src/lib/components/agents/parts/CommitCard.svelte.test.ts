import type { CommitOutput } from "./codingActivity";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import CommitCardHarness from "./CommitCardHarness.test.svelte";

const commit = (author?: CommitOutput["author"]): CommitOutput => ({
  repository: "reintersect/reintersect",
  sha: "6d7e1490f2a1c0b7d4e8a9f3b2c1d0e9f8a7b6c5",
  message: "feat(dashboard): rework agents cat easter egg",
  filesChanged: 5,
  additions: 98,
  deletions: 4,
  author: author ?? { name: "brunostjohn", email: "1+brunostjohn@users.noreply.github.com" },
  committedAt: "2026-09-22T10:15:30.000Z",
  files: [],
  filesTruncated: false,
});

afterEach(cleanup);

describe("CommitCard", () => {
  it("shows the author's GitHub picture and names the avatar after them", () => {
    const { container } = render(CommitCardHarness, {
      commit: commit({
        name: "brunostjohn",
        email: "1+brunostjohn@users.noreply.github.com",
        login: "brunostjohn",
        avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
      }),
    });

    expect(container.querySelector("[data-avatar-image]")?.getAttribute("src")).toBe(
      "https://avatars.githubusercontent.com/u/1?v=4",
    );
    expect(screen.getByRole("img", { name: "brunostjohn" })).not.toBeNull();
  });

  it("keeps the initial when an older commit carries no picture", () => {
    const { container } = render(CommitCardHarness, { commit: commit() });

    expect(container.querySelector("[data-avatar-image]")).toBeNull();
    expect(container.querySelector("[data-avatar-fallback]")?.textContent?.trim()).toBe("B");
  });

  it("takes both initials from a member without a GitHub connection", () => {
    const { container } = render(CommitCardHarness, {
      commit: commit({
        name: "Ada Lovelace",
        email: "ada@example.com",
        avatarUrl: "https://apollo.cdn.reintersect.com/avatars/ada.png",
      }),
    });

    expect(container.querySelector("[data-avatar-image]")?.getAttribute("src")).toBe(
      "https://apollo.cdn.reintersect.com/avatars/ada.png",
    );
    expect(container.querySelector("[data-avatar-fallback]")?.textContent?.trim()).toBe("AL");
  });

  it("drops the avatar when the commit has no author at all", () => {
    const { author, ...withoutAuthor } = commit();
    const { container } = render(CommitCardHarness, {
      commit: withoutAuthor as unknown as CommitOutput,
    });

    expect(container.querySelector("[data-avatar-root]")).toBeNull();
    expect(container.querySelector("[data-commit-message]")).not.toBeNull();
  });
});

it("keeps a partial commit visible without incomplete file paths", async () => {
  const { container } = render(CommitCardHarness, {
    commit: {
      repository: "org/repo",
      sha: "123456789",
      message: "Work in progress",
      files: [undefined, {}, { path: "src/a.ts" }],
    },
  });

  expect(container.querySelector("[data-commit-message]")?.textContent).toContain(
    "Work in progress",
  );
  await fireEvent.click(screen.getByRole("button", { name: "Work in progress" }));

  expect(container.textContent).toContain("a.ts");
  expect(container.textContent).not.toContain("undefined");
});
