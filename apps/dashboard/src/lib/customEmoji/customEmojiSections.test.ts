import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
import type { CustomEmojiCircle, WorkspaceEmojiSource } from "./types";
import { describe, expect, it } from "vitest";
import { buildCustomEmojiSections, WORKSPACE_SECTION_ID } from "./customEmojiSections";

const WORKSPACE: WorkspaceEmojiSource = {
  kind: "workspace",
  orgId: "org-acme",
  name: "Acme",
  logoSrc: "https://cdn.example.com/logo.png",
  logoSrcset: undefined,
};

const circle = (id: string, name: string, emoji: string | null = "🎨"): CustomEmojiCircle => ({
  id,
  name,
  slug: name.toLowerCase(),
  emoji,
  role: "member",
});

const record = (id: string, teamId: string | null): CustomEmojiRecord => ({
  id,
  name: id,
  aliases: [],
  teamId,
  src: `https://cdn.example.com/${id}.png`,
  srcset: undefined,
  animated: false,
  colourMap: null,
  meaning: null,
  caption: null,
  addedByMemberId: null,
  createdAt: 1,
  deletedAt: null,
});

const DESIGN = circle("team-design", "Design");
const ZEBRA = circle("team-zebra", "zebra", null);
const ALPHA = circle("team-alpha", "Alpha", "🅰️");

const sectionIds = (sections: ReadonlyArray<{ id: string }>) =>
  sections.map((section) => section.id);

describe("buildCustomEmojiSections", () => {
  it("puts the current circle first, then the workspace, then other circles by name", () => {
    const sections = buildCustomEmojiSections({
      offered: [
        record("zebra-1", ZEBRA.id),
        record("workspace-1", null),
        record("alpha-1", ALPHA.id),
        record("design-1", DESIGN.id),
      ],
      circles: [ZEBRA, DESIGN, ALPHA],
      workspace: WORKSPACE,
      currentTeamId: DESIGN.id,
    });

    expect(sectionIds(sections)).toEqual([
      "circle:team-design",
      WORKSPACE_SECTION_ID,
      "circle:team-alpha",
      "circle:team-zebra",
    ]);
  });

  it("labels the workspace section with its avatar and name and circles with their glyph", () => {
    const [workspace, alpha, zebra] = buildCustomEmojiSections({
      offered: [
        record("workspace-1", null),
        record("alpha-1", ALPHA.id),
        record("zebra-1", ZEBRA.id),
      ],
      circles: [ZEBRA, ALPHA],
      workspace: WORKSPACE,
      currentTeamId: null,
    });

    expect(workspace?.label).toBe("Acme");
    expect(workspace?.icon).toEqual({
      kind: "avatar",
      id: "org-acme",
      name: "Acme",
      src: WORKSPACE.logoSrc,
      srcset: undefined,
    });
    expect(alpha?.icon).toEqual({ kind: "emoji", glyph: "🅰️" });
    expect(alpha?.label).toBe("Alpha");
    expect(zebra?.icon.kind).toBe("emoji");
  });

  it("maps records to picker items in their offered order", () => {
    const [workspace] = buildCustomEmojiSections({
      offered: [
        record("second", null),
        { ...record("first", null), animated: true, aliases: ["primary", "one"] },
      ],
      circles: [],
      workspace: WORKSPACE,
      currentTeamId: null,
    });

    expect(workspace?.items).toEqual([
      {
        id: "second",
        name: "second",
        aliases: [],
        src: "https://cdn.example.com/second.png",
        srcset: undefined,
        animated: false,
      },
      {
        id: "first",
        name: "first",
        aliases: ["primary", "one"],
        src: "https://cdn.example.com/first.png",
        srcset: undefined,
        animated: true,
      },
    ]);
  });

  it("omits other circles without emoji", () => {
    const sections = buildCustomEmojiSections({
      offered: [record("design-1", DESIGN.id)],
      circles: [DESIGN, ALPHA, ZEBRA],
      workspace: WORKSPACE,
      currentTeamId: null,
    });

    expect(sectionIds(sections)).toEqual([WORKSPACE_SECTION_ID, "circle:team-design"]);
  });

  it("keeps only the workspace section when nothing has emoji, even for the current circle", () => {
    const sections = buildCustomEmojiSections({
      offered: [],
      circles: [DESIGN, ALPHA],
      workspace: WORKSPACE,
      currentTeamId: DESIGN.id,
    });

    expect(sectionIds(sections)).toEqual([WORKSPACE_SECTION_ID]);
    expect(sections[0]?.items).toEqual([]);
  });

  it("offers adding to the workspace and to every circle that shows", () => {
    const sections = buildCustomEmojiSections({
      offered: [record("design-1", DESIGN.id), record("alpha-1", ALPHA.id)],
      circles: [DESIGN, ALPHA],
      workspace: WORKSPACE,
      currentTeamId: DESIGN.id,
    });

    expect(sections.map(({ id, source, addable }) => ({ id, source, addable }))).toEqual([
      { id: "circle:team-design", source: { kind: "circle", teamId: DESIGN.id }, addable: true },
      { id: WORKSPACE_SECTION_ID, source: { kind: "workspace" }, addable: true },
      { id: "circle:team-alpha", source: { kind: "circle", teamId: ALPHA.id }, addable: true },
    ]);
  });

  it("ignores a current circle the viewer does not belong to", () => {
    const sections = buildCustomEmojiSections({
      offered: [record("workspace-1", null)],
      circles: [DESIGN],
      workspace: WORKSPACE,
      currentTeamId: "team-unknown",
    });

    expect(sectionIds(sections)).toEqual([WORKSPACE_SECTION_ID]);
  });
});
