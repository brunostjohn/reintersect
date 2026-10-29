import type { OwnerStory } from "#collab/owner/state";
import { describe, expect, it } from "@effect/vitest";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { Array, HashMap, Option } from "effect";
import { persistedCitationIndex } from "#collab/owner/citationIndex";
import { initialLedger, takeFlushSnapshot, titleMirrorOf } from "#collab/owner/ledger";
import { withView } from "#collab/owner/state";
import { emptyWriteIndex } from "#collab/owner/writes";
import { LeaseClock } from "#collab/ownership/lease";
import {
  CORE,
  clientEdit,
  docOf,
  P1,
  PUBLIC,
  registered,
  SECTION_ANCHOR,
  storyOf,
  viewOf,
} from "./testFixtures";

const ledgerOf = (story: OwnerStory) =>
  initialLedger({
    story,
    lease: LeaseClock.fromRenewStart(0n),
    writes: emptyWriteIndex(),
    rows: HashMap.empty(),
    origins: HashMap.empty(),
    gates: [],
    title: titleMirrorOf(story.core),
    citations: persistedCitationIndex([]),
  });

const flushedBase = (story: OwnerStory) => {
  const [snapshot] = takeFlushSnapshot(ledgerOf(story), { now: new Date(0), seal: false });

  return Option.flatMap(snapshot, ({ views }) => Option.map(Array.head(views), ({ base }) => base));
};

const edited = clientEdit({
  story: registered(storyOf(CORE), PUBLIC),
  signature: PUBLIC,
  node: docOf(paragraph("p1", text("Kept while held")), SECTION_ANCHOR),
});

describe("takeFlushSnapshot", () => {
  it("saves a view's edits with the projection they were made from", () => {
    expect(flushedBase(edited)).toEqual(Option.some(viewOf(edited, PUBLIC).projection.doc));
  });

  it("saves a held view's edits with the base they were made from", () => {
    const heldBase = docOf(P1, SECTION_ANCHOR);
    const held = withView(edited, { ...viewOf(edited, PUBLIC), heldBase: Option.some(heldBase) });

    expect(flushedBase(held)).toEqual(Option.some(heldBase));
  });
});
