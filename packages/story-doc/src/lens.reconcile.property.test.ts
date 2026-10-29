import type { Node } from "@tiptap/pm/model";
import type { FoldViewInput, Signature } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Either, HashSet, Option } from "effect";
import { lensScenarioArbitrary, viewEditScriptsArbitrary } from "#testing/arbitraries";
import { gated, paragraph, privateSection, storyDoc, testSignature, text } from "#testing/index";
import {
  anchorIdOf,
  docJson,
  hiddenBlock,
  hiddenInline,
  projected,
  schema,
  TEAM,
  viewInput,
} from "./fold.fixtures.ts";
import { checkViewSafe } from "./leak.ts";
import {
  editView,
  foldViews,
  isCleanFold,
  LENS_PROPERTY_OPTIONS,
  statusOf,
  touchedBlocks,
  withoutFoldIds,
} from "./lens.fixtures.ts";
import { reconcile } from "./reconcile.ts";

interface PathsOptions {
  readonly core: Node;
  readonly user: FoldViewInput;
  readonly server: FoldViewInput;
}

interface SignedViews {
  readonly user: Signature;
  readonly server: Signature;
}

const PUBLIC = testSignature();

const TEAM_SIGNATURE = testSignature(TEAM);

const CLEAN_FOLD = { _tag: "folded", dropped: 0, exact: true, drops: [] };

const paths = ({ core, user, server }: PathsOptions) => {
  const together = foldViews({ core, views: [user, server] });
  const serverFirst = foldViews({ core, views: [server] });
  const merged = reconcile({
    base: user.base,
    next: user.next,
    current: projected(serverFirst.core, user.signature).doc,
    schema,
  });
  const reconciled = foldViews({
    core: serverFirst.core,
    views: [viewInput({ core: serverFirst.core, signature: user.signature, next: merged.merged })],
  });

  return { together, serverFirst, merged, reconciled };
};

const cleanEverywhere = (
  { together, serverFirst }: ReturnType<typeof paths>,
  { user, server }: SignedViews,
) =>
  isCleanFold(statusOf(together, user)) &&
  isCleanFold(statusOf(together, server)) &&
  isCleanFold(statusOf(serverFirst, server));

const togetherStatuses = ({ together }: ReturnType<typeof paths>) =>
  Array.map([PUBLIC, TEAM_SIGNATURE], (signature) =>
    Option.getOrNull(statusOf(together, signature)),
  );

describe("lens reconcile properties", () => {
  it.prop(
    "reconciles a stale view to the core one pass gives, when user and server touch disjoint blocks",
    [lensScenarioArbitrary, viewEditScriptsArbitrary(3)],
    ([{ core, signatures }, scripts]) => {
      const [userSignature, serverSignature] = signatures;
      const user = editView({
        core,
        signature: userSignature,
        signatures,
        edits: scripts[0],
        idPrefix: "u",
      });
      const server = editView({
        core,
        signature: serverSignature,
        signatures,
        edits: scripts[1],
        idPrefix: "s",
      });
      const result = paths({ core, user, server });
      const disjoint =
        HashSet.size(HashSet.intersection(touchedBlocks(user), touchedBlocks(server))) === 0;

      expect(() => result.reconciled.core.check()).not.toThrow();

      if (disjoint && cleanEverywhere(result, { user: userSignature, server: serverSignature })) {
        expect(result.merged.dropped).toBe(0);
        expect(withoutFoldIds(docJson(result.reconciled.core))).toEqual(
          withoutFoldIds(docJson(result.together.core)),
        );
      }
    },
    LENS_PROPERTY_OPTIONS,
  );

  it.prop(
    "keeps a reconciled view safe for its reader whenever the reader's own edits were",
    [lensScenarioArbitrary, viewEditScriptsArbitrary(3)],
    ([{ core, signatures }, scripts]) => {
      const [userSignature, serverSignature] = signatures;
      const user = editView({
        core,
        signature: userSignature,
        signatures,
        edits: scripts[0],
        idPrefix: "u",
      });
      const server = editView({
        core,
        signature: serverSignature,
        signatures,
        edits: scripts[1],
        idPrefix: "s",
      });
      const options = { schema, signature: userSignature };
      const { merged } = paths({ core, user, server });

      if (Either.isRight(checkViewSafe(user.next, options))) {
        expect(Either.getLeft(checkViewSafe(merged.merged, options))).toEqual(Option.none());
      }
    },
    LENS_PROPERTY_OPTIONS,
  );

  it("keeps a user's edits around an inline anchor they deleted in a block the server never touched", () => {
    const core = storyDoc(
      "Launch",
      paragraph("p1", text("a"), gated("X", TEAM), text("b")),
      paragraph("p2", text("c")),
    );
    const anchor = hiddenInline(anchorIdOf(projected(core, PUBLIC), "i:p1:0"));
    const user = viewInput({
      core,
      signature: PUBLIC,
      next: storyDoc("Launch", paragraph("p1", text("a")), paragraph("p2", text("c"))),
    });
    const server = viewInput({
      core,
      signature: TEAM_SIGNATURE,
      next: storyDoc(
        "Launch",
        paragraph("p1", text("a"), gated("X", TEAM), text("b")),
        paragraph("p2", text("cd")),
      ),
    });
    const result = paths({ core, user, server });

    expect(togetherStatuses(result)).toEqual([CLEAN_FOLD, CLEAN_FOLD]);
    expect(docJson(projected(result.together.core, PUBLIC).doc)).toEqual(
      docJson(storyDoc("Launch", paragraph("p1", text("a"), anchor), paragraph("p2", text("cd")))),
    );
    expect(docJson(result.reconciled.core)).toEqual(docJson(result.together.core));
  });

  it("keeps a user's doc-level edits next to a hidden block anchor they deleted", () => {
    const section = privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret")));
    const core = storyDoc(
      "Launch",
      paragraph("p1", text("One")),
      section,
      paragraph("p3", text("Three")),
      paragraph("p4", text("Four")),
    );
    const anchor = hiddenBlock(anchorIdOf(projected(core, PUBLIC), "b:s1"));
    const user = viewInput({
      core,
      signature: PUBLIC,
      next: storyDoc(
        "Launch",
        paragraph("u1", text("New")),
        paragraph("p3", text("Three!")),
        paragraph("p4", text("Four")),
      ),
    });
    const server = viewInput({
      core,
      signature: TEAM_SIGNATURE,
      next: storyDoc(
        "Launch",
        paragraph("p1", text("One")),
        section,
        paragraph("p3", text("Three")),
        paragraph("p4", text("Four?")),
      ),
    });
    const result = paths({ core, user, server });

    expect(togetherStatuses(result)).toEqual([CLEAN_FOLD, CLEAN_FOLD]);
    expect(docJson(projected(result.together.core, PUBLIC).doc)).toEqual(
      docJson(
        storyDoc(
          "Launch",
          anchor,
          paragraph("u1", text("New")),
          paragraph("p3", text("Three!")),
          paragraph("p4", text("Four?")),
        ),
      ),
    );
    expect(result.merged.dropped).toBe(0);
    expect(docJson(result.reconciled.core)).toEqual(docJson(result.together.core));
  });

  it("keeps a user's edit between two blocks where the server gated new text", () => {
    const core = storyDoc(
      "Launch",
      paragraph("p1", text("one")),
      paragraph("p2", text("two")),
      paragraph("p3", text("three")),
    );
    const user = viewInput({
      core,
      signature: PUBLIC,
      next: storyDoc(
        "Launch",
        paragraph("p1", text("one")),
        paragraph("p2", text("two!")),
        paragraph("p3", text("three")),
      ),
    });
    const server = viewInput({
      core,
      signature: TEAM_SIGNATURE,
      next: storyDoc(
        "Launch",
        paragraph("p1", text("o"), gated("ne", TEAM)),
        paragraph("p2", text("two")),
        paragraph("p3", text("th"), gated("ree", TEAM)),
      ),
    });
    const result = paths({ core, user, server });

    expect(togetherStatuses(result)).toEqual([CLEAN_FOLD, CLEAN_FOLD]);
    expect(result.merged.dropped).toBe(0);
    expect(docJson(result.reconciled.core)).toEqual(
      docJson(
        storyDoc(
          "Launch",
          paragraph("p1", text("o"), gated("ne", TEAM)),
          paragraph("p2", text("two!")),
          paragraph("p3", text("th"), gated("ree", TEAM)),
        ),
      ),
    );
    expect(docJson(result.reconciled.core)).toEqual(docJson(result.together.core));
  });
});
