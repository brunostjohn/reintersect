import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  CITATION_SOURCES_SHOWN,
  prefetchedCitationSources,
  shownCitationSources,
} from "./citationSources";

const reply = (ref: string): ProvenanceSource => ({ kind: "reply", ref, quote: null });

const resource = (ref: string, via: string | null): ProvenanceSource => ({
  kind: "resource",
  provider: "linear",
  ref,
  label: ref,
  url: `https://linear.app/acme/issue/${ref}`,
  part: { partId: `${ref}-body`, kind: "body", url: null, author: null, bot: false },
  quote: "Retry the sync",
  via: via === null ? null : { kind: "reply", ref: via },
});

const refs = (sources: ReadonlyArray<{ readonly ref: string }>) =>
  Array.map(sources, ({ ref }) => ref);

describe("shownCitationSources", () => {
  it("lists every source up to the cap", () => {
    const sources = Array.makeBy(3, (index) => reply(`reply-${index}`));

    expect(shownCitationSources(sources)).toEqual(sources);
  });

  it("stops at the cap, keeping the first sources in their written order", () => {
    const sources = Array.makeBy(CITATION_SOURCES_SHOWN + 2, (index) => reply(`reply-${index}`));

    expect(refs(shownCitationSources(sources))).toEqual(
      Array.makeBy(CITATION_SOURCES_SHOWN, (index) => `reply-${index}`),
    );
  });
});

describe("prefetchedCitationSources", () => {
  it("warms the message behind each shown source once", () => {
    expect(
      refs(
        prefetchedCitationSources([
          reply("reply-1"),
          resource("REI-1", "reply-1"),
          resource("REI-2", "reply-2"),
          resource("REI-3", null),
        ]),
      ),
    ).toEqual(["reply-1", "reply-2"]);
  });

  it("never warms a source the popover doesn't show", () => {
    const sources = Array.makeBy(CITATION_SOURCES_SHOWN + 2, (index) => reply(`reply-${index}`));

    expect(refs(prefetchedCitationSources(sources))).toEqual(refs(shownCitationSources(sources)));
  });
});
