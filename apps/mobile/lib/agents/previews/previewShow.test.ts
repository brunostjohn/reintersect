/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { browserNotice } from "./browserNotice";
import { planPreviewShow } from "./previewShow";

const blank = { id: "tab-blank", kind: "browser", targetId: null, path: null, title: "Browser" };
const docs = { id: "tab-docs", kind: "browser", targetId: "docs", path: "/guides", title: "Docs" };

it("fills a blank tab with the picked preview at its root", () => {
  expect(
    planPreviewShow({
      tab: blank,
      tabs: [blank],
      target: { id: "store" },
      requestedPath: undefined,
      title: "Storefront",
    }),
  ).toEqual({
    moved: true,
    path: "/",
    activate: undefined,
    navigate: { id: "tab-blank", targetId: "store", path: "/", title: "Storefront" },
  });
});

it("reveals the tab that already shows a preview instead of duplicating it", () => {
  expect(
    planPreviewShow({
      tab: blank,
      tabs: [blank, docs],
      target: { id: "docs" },
      requestedPath: undefined,
      title: "Docs app",
    }),
  ).toEqual({ moved: true, path: "/guides", activate: "tab-docs", navigate: undefined });
});

it("moves the current preview to a new path and keeps its title", () => {
  expect(
    planPreviewShow({
      tab: docs,
      tabs: [docs],
      target: { id: "docs" },
      requestedPath: "/api",
      title: "Docs app",
    }).navigate,
  ).toEqual({ id: "tab-docs", targetId: "docs", path: "/api", title: "Docs" });
});

it("says why a tab shows no page", () => {
  const notice = (
    presentation: Parameters<typeof browserNotice>[0]["presentation"],
    targetId: string | null,
  ) =>
    browserNotice({ presentation, opensPage: false, targetId, previewCount: 0, agent: "Codex" })
      ?.title;

  expect(notice("unavailable", null)).toBe("No previews yet");
  expect(notice("waiting", "docs")).toBe("Waiting for the app to answer");
  expect(notice("idle", "docs")).toBe("The sandbox is asleep");
  expect(notice("unavailable", "docs")).toBe("This preview is gone");
  expect(notice("link", "docs")).toBeUndefined();
  expect(
    browserNotice({
      presentation: "unavailable",
      opensPage: false,
      targetId: null,
      previewCount: 2,
      agent: "Codex",
    }),
  ).toBeUndefined();
});
