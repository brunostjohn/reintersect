import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { gated, paragraph, privateSection, storyDoc, testSignature, text } from "#testing/index";
import {
  blockOf,
  docJson,
  foldOptions,
  projected,
  schema,
  TEAM,
  textOf,
  viewInput,
} from "./fold.fixtures.ts";
import { foldPass } from "./fold.ts";
import { reconcile } from "./reconcile.ts";

interface ReconcileCase {
  readonly base: Node;
  readonly next: Node;
  readonly current: Node;
}

const P1 = paragraph("p1", text("Hello abc"));

const P2 = paragraph("p2", text("Two"));

const P3 = paragraph("p3", text("Three"));

const BASE = storyDoc("Launch", P1, P2, P3);

const PUBLIC = testSignature();

const SECTION = privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret")));

const reconciled = (input: ReconcileCase) => {
  const result = reconcile({ ...input, schema });

  expect(() => result.merged.check()).not.toThrow();

  return result;
};

const publicView = (core: Node) => projected(core, PUBLIC).doc;

describe("reconcile", () => {
  it("keeps both edit sets when the user and the server touch different blocks", () => {
    const { merged, dropped, exact } = reconciled({
      base: BASE,
      next: storyDoc("Launch", paragraph("p1", text("Hello abc!")), P3),
      current: storyDoc("Launch", P1, P2, paragraph("p3", text("Three?"))),
    });

    expect({ dropped, exact }).toEqual({ dropped: 0, exact: true });
    expect(docJson(merged)).toEqual(
      docJson(
        storyDoc("Launch", paragraph("p1", text("Hello abc!")), paragraph("p3", text("Three?"))),
      ),
    );
  });

  it("lets the server win a same-range conflict and drops only the user's conflicting step", () => {
    const { merged, dropped } = reconciled({
      base: BASE,
      next: storyDoc(
        "Launch",
        paragraph("p1", text("Hello xyz")),
        P2,
        paragraph("p3", text("Three!")),
      ),
      current: storyDoc("Launch", paragraph("p1", text("Hello mno")), P2, P3),
    });

    expect(dropped).toBe(1);
    expect(docJson(merged)).toEqual(
      docJson(
        storyDoc("Launch", paragraph("p1", text("Hello mno")), P2, paragraph("p3", text("Three!"))),
      ),
    );
  });

  it("never duplicates an edit the user and the server both made", () => {
    const current = storyDoc("Launch", paragraph("p1", text("Hello xyz")), P2, P3);
    const { merged, dropped } = reconciled({ base: BASE, next: current, current });

    expect(dropped).toBe(1);
    expect(docJson(merged)).toEqual(docJson(current));
  });

  it("keeps a block the server edited when the user deleted it", () => {
    const current = storyDoc("Launch", P1, paragraph("p2", text("Two!")), P3);
    const { merged, dropped } = reconciled({
      base: BASE,
      next: storyDoc("Launch", P1, P3),
      current,
    });

    expect(dropped).toBe(1);
    expect(docJson(merged)).toEqual(docJson(current));
  });

  it("returns the current document itself when the user made no edits", () => {
    const current = storyDoc("Launch", P1, paragraph("p2", text("Two!")), P3);
    const same = reconciled({ base: BASE, next: BASE, current });
    const equal = reconciled({ base: BASE, next: storyDoc("Launch", P1, P2, P3), current });

    expect([same.dropped, same.exact, equal.dropped, equal.exact]).toEqual([0, true, 0, true]);
    expect(same.merged).toBe(current);
    expect(equal.merged).toBe(current);
  });

  it("lands user edits around a hidden section the server added", () => {
    const { merged, dropped } = reconciled({
      base: publicView(storyDoc("Launch", P1, P3)),
      next: storyDoc(
        "Launch",
        paragraph("p1", text("Hello abc!")),
        paragraph("p3", text("Three!")),
      ),
      current: publicView(storyDoc("Launch", P1, SECTION, P3)),
    });

    expect(dropped).toBe(0);
    expect(docJson(merged)).toEqual(
      docJson(
        publicView(
          storyDoc(
            "Launch",
            paragraph("p1", text("Hello abc!")),
            SECTION,
            paragraph("p3", text("Three!")),
          ),
        ),
      ),
    );
  });

  it("hands the fold a merged view it accepts against the current core", () => {
    const core = storyDoc("Launch", P1, SECTION, P3);
    const { merged } = reconciled({
      base: publicView(storyDoc("Launch", P1, P3)),
      next: storyDoc(
        "Launch",
        paragraph("p1", text("Hello abc!")),
        paragraph("p3", text("Three!")),
      ),
      current: publicView(core),
    });
    const result = foldPass(
      foldOptions({ core, views: [viewInput({ core, signature: PUBLIC, next: merged })] }),
    );

    expect(result.views.get(PUBLIC.sigHash)).toEqual({
      _tag: "folded",
      dropped: 0,
      exact: true,
      drops: [],
    });
    expect([textOf(result.core, "p1"), textOf(result.core, "p3")]).toEqual([
      "Hello abc!",
      "Three!",
    ]);
    expect(blockOf(result.core, "s1").node.eq(blockOf(core, "s1").node)).toBe(true);
  });

  it("drops a user edit inside text the server changed around a new hidden run", () => {
    const serverP1 = paragraph("p1", text("Hello "), gated("secret ", TEAM), text("there now"));
    const { merged, dropped, exact } = reconciled({
      base: publicView(storyDoc("Launch", paragraph("p1", text("Hello there")), P3)),
      next: storyDoc(
        "Launch",
        paragraph("p1", text("Hello thee")),
        paragraph("p3", text("Three!")),
      ),
      current: publicView(storyDoc("Launch", serverP1, P3)),
    });

    expect({ dropped, exact }).toEqual({ dropped: 1, exact: true });
    expect(docJson(merged)).toEqual(
      docJson(publicView(storyDoc("Launch", serverP1, paragraph("p3", text("Three!"))))),
    );
  });
});
