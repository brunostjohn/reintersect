import type { BookmarkRow } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  bookmarkDialogCopy,
  bookmarkFormKind,
  deleteFolderDescription,
  folderIdForChoice,
  initialBookmarkForm,
  NEW_FOLDER_CHOICE,
  NO_FOLDER_CHOICE,
  nextBookmarkName,
  parseBookmarkLink,
  suggestBookmarkName,
  validateBookmarkForm,
} from "./bookmarkDialogForm";

const row = (overrides: Partial<BookmarkRow>) =>
  ({
    id: "b1",
    teamId: "team-1",
    parentId: null,
    kind: "link",
    name: "Roadmap",
    href: "https://example.com/roadmap",
    emoji: null,
    position: "a0",
    addedByMemberId: null,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }) as BookmarkRow;

const VALID_LINK = {
  mode: "add",
  kind: "link",
  link: "example.com",
  name: "Example",
  folderChoice: NO_FOLDER_CHOICE,
  newFolderName: "",
} as const;

describe("parseBookmarkLink", () => {
  it("adds https to a bare host", () => {
    expect(parseBookmarkLink("example.com/docs")).toEqual(Option.some("https://example.com/docs"));
  });

  it("rejects empty and non-web input", () => {
    expect(Option.isNone(parseBookmarkLink(""))).toBe(true);
    expect(Option.isNone(parseBookmarkLink("mailto:someone@example.com"))).toBe(true);
    expect(Option.isNone(parseBookmarkLink("not a link"))).toBe(true);
  });
});

describe("suggestBookmarkName", () => {
  it("returns the hostname of a parseable link", () => {
    expect(suggestBookmarkName("https://docs.example.com/a")).toEqual(
      Option.some("docs.example.com"),
    );
    expect(suggestBookmarkName("linear.app")).toEqual(Option.some("linear.app"));
  });

  it("returns none for blank input", () => {
    expect(Option.isNone(suggestBookmarkName("   "))).toBe(true);
  });
});

describe("nextBookmarkName", () => {
  it("fills an empty name with the title", () => {
    expect(nextBookmarkName({ current: "", lastSuggestion: "", title: "Roadmap" })).toBe("Roadmap");
  });

  it("replaces the name the form suggested last", () => {
    expect(
      nextBookmarkName({ current: "example.com", lastSuggestion: "example.com", title: "Roadmap" }),
    ).toBe("Roadmap");
  });

  it("keeps a name the person typed", () => {
    expect(
      nextBookmarkName({ current: "Our plan", lastSuggestion: "example.com", title: "Roadmap" }),
    ).toBe("Our plan");
  });

  it("keeps the name when the title is empty", () => {
    expect(
      nextBookmarkName({ current: "example.com", lastSuggestion: "example.com", title: "" }),
    ).toBe("example.com");
  });
});

describe("validateBookmarkForm", () => {
  it("accepts a valid link", () => {
    expect(Option.isNone(validateBookmarkForm(VALID_LINK))).toBe(true);
  });

  it("flags the link first", () => {
    expect(validateBookmarkForm({ ...VALID_LINK, link: "", name: "" })).toEqual(
      Option.some({ field: "link", message: "Enter a full web address" }),
    );
  });

  it("requires a name", () => {
    expect(validateBookmarkForm({ ...VALID_LINK, name: "   " })).toEqual(
      Option.some({ field: "name", message: "Add a name" }),
    );
  });

  it("requires a new folder name only when a new folder is chosen", () => {
    expect(validateBookmarkForm({ ...VALID_LINK, folderChoice: NEW_FOLDER_CHOICE })).toEqual(
      Option.some({ field: "newFolderName", message: "Name the new folder" }),
    );
    expect(
      Option.isNone(
        validateBookmarkForm({
          ...VALID_LINK,
          folderChoice: NEW_FOLDER_CHOICE,
          newFolderName: "Docs",
        }),
      ),
    ).toBe(true);
  });

  it("ignores the link for folders", () => {
    expect(
      Option.isNone(
        validateBookmarkForm({ ...VALID_LINK, mode: "newFolder", kind: "folder", link: "" }),
      ),
    ).toBe(true);
  });
});

describe("dialog mode helpers", () => {
  it("derives the kind and copy for each mode", () => {
    const folder = row({ kind: "folder", href: null });

    expect(bookmarkFormKind({ kind: "add", parentId: null })).toBe("link");
    expect(bookmarkFormKind({ kind: "newFolder" })).toBe("folder");
    expect(bookmarkFormKind({ kind: "edit", bookmark: folder })).toBe("folder");
    expect(bookmarkDialogCopy({ kind: "add", parentId: null }).title).toBe("Add a bookmark");
    expect(bookmarkDialogCopy({ kind: "newFolder" }).action).toBe("Create folder");
    expect(bookmarkDialogCopy({ kind: "edit", bookmark: row({}) }).title).toBe("Edit bookmark");
    expect(bookmarkDialogCopy({ kind: "edit", bookmark: folder }).title).toBe("Edit folder");
  });

  it("seeds the form from the mode", () => {
    expect(initialBookmarkForm({ kind: "add", parentId: "f1" }).folderChoice).toBe("f1");
    expect(initialBookmarkForm({ kind: "add", parentId: null }).folderChoice).toBe(
      NO_FOLDER_CHOICE,
    );
    expect(
      initialBookmarkForm({ kind: "edit", bookmark: row({ parentId: "f2", emoji: "🚀" }) }),
    ).toEqual({
      link: "https://example.com/roadmap",
      name: "Roadmap",
      emoji: "🚀",
      folderChoice: "f2",
    });
  });

  it("maps folder choices to parent ids", () => {
    expect(folderIdForChoice(NO_FOLDER_CHOICE)).toBeNull();
    expect(folderIdForChoice(NEW_FOLDER_CHOICE)).toBeNull();
    expect(folderIdForChoice("f1")).toBe("f1");
  });
});

describe("deleteFolderDescription", () => {
  it("pluralises the bookmark count", () => {
    expect(deleteFolderDescription({ name: "Docs", count: 0 })).toBe("This removes Docs.");
    expect(deleteFolderDescription({ name: "Docs", count: 1 })).toBe(
      "This removes Docs and the 1 bookmark inside it.",
    );
    expect(deleteFolderDescription({ name: "Docs", count: 3 })).toBe(
      "This removes Docs and the 3 bookmarks inside it.",
    );
  });
});
