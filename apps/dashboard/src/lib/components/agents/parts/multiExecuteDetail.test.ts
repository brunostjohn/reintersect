import type { MultiExecuteRow } from "./activity";
import type { StoredToolOutputView } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { multiExecuteRowScope, scopedFullOutput, scopedStoredOutput } from "./multiExecuteDetail";
import { STORED_CONNECTOR_OUTPUT } from "./storedOutputFixtures";

const SEARCH_ROW: MultiExecuteRow = {
  kind: "webSearch",
  call: { index: 0, toolSlug: "COMPOSIO_SEARCH_WEB", sources: [] },
};

const APPS_ROW: MultiExecuteRow = { kind: "connectedApps" };

const call = (index: number) => ({
  index,
  toolSlug: `TOOL_${index}`,
  successful: true,
  error: undefined,
  itemCount: undefined,
  preview: undefined,
  sources: [],
});

const CONNECTOR_VIEW: StoredToolOutputView = {
  kind: "connector",
  error: "Two calls failed.",
  calls: [call(0), call(1), call(2)],
};

const PREVIEW_VIEW: StoredToolOutputView = { kind: "preview", preview: "Request timed out." };

const contentOf = (block: Option.Option<{ readonly content: string }>) =>
  Option.getOrThrow(block).content;

describe("multiExecuteRowScope", () => {
  it("gives a lone row every call and the whole output", () => {
    expect(multiExecuteRowScope({ rows: [APPS_ROW], index: 0, toolCount: 3 })).toEqual({
      indices: undefined,
      whole: true,
    });
    expect(multiExecuteRowScope({ rows: [{ kind: "combined" }], index: 0, toolCount: 3 })).toEqual({
      indices: undefined,
      whole: true,
    });
  });

  it("splits a search row from the connected apps row", () => {
    const rows = [SEARCH_ROW, APPS_ROW];

    expect(multiExecuteRowScope({ rows, index: 0, toolCount: 3 })).toEqual({
      indices: new Set([0]),
      whole: false,
    });
    expect(multiExecuteRowScope({ rows, index: 1, toolCount: 3 })).toEqual({
      indices: new Set([1, 2]),
      whole: true,
    });
  });
});

describe("scopedStoredOutput", () => {
  it("keeps a row's own calls and gives the output's error to the last row", () => {
    expect(scopedStoredOutput(CONNECTOR_VIEW, { indices: new Set([1, 2]), whole: true })).toEqual(
      Option.some({ kind: "connector", error: "Two calls failed.", calls: [call(1), call(2)] }),
    );
    expect(scopedStoredOutput(CONNECTOR_VIEW, { indices: new Set([0]), whole: false })).toEqual(
      Option.some({ kind: "connector", error: undefined, calls: [call(0)] }),
    );
  });

  it("shows an output preview on the last row only", () => {
    expect(scopedStoredOutput(PREVIEW_VIEW, { indices: new Set([0]), whole: true })).toEqual(
      Option.some(PREVIEW_VIEW),
    );
    expect(scopedStoredOutput(PREVIEW_VIEW, { indices: new Set([0]), whole: false })).toEqual(
      Option.none(),
    );
  });
});

describe("scopedFullOutput", () => {
  it("shows a row the full results of its own calls", () => {
    const content = contentOf(
      scopedFullOutput(STORED_CONNECTOR_OUTPUT, { indices: new Set([1, 2]), whole: true }),
    );

    expect(JSON.parse(content)).toEqual(STORED_CONNECTOR_OUTPUT.data.results.slice(1));
  });

  it("shows a lone row the whole output", () => {
    const content = contentOf(
      scopedFullOutput(STORED_CONNECTOR_OUTPUT, { indices: undefined, whole: true }),
    );

    expect(JSON.parse(content)).toEqual(STORED_CONNECTOR_OUTPUT);
  });

  it("puts an output that is not connector-shaped on the last row", () => {
    expect(scopedFullOutput("Request timed out.", { indices: new Set([0]), whole: true })).toEqual(
      Option.some({ language: "plaintext", content: "Request timed out." }),
    );
    expect(scopedFullOutput("Request timed out.", { indices: new Set([0]), whole: false })).toEqual(
      Option.none(),
    );
  });

  it("skips highlighting an output too large to highlight quickly", () => {
    const large = { data: { results: [{ index: 0, response: "x".repeat(300 * 1024) }] } };

    expect(
      Option.map(
        scopedFullOutput(large, { indices: new Set([0]), whole: true }),
        (block) => block.language,
      ),
    ).toEqual(Option.some("plaintext"));
  });
});
