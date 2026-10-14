import type { StructureRow } from "./structureView";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { structureView } from "./structureView";

const row = (overrides: Partial<StructureRow> = {}): StructureRow => ({
  historyMode: "chat",
  structureStatus: "running",
  structureMessagesTotal: 3820,
  structureMessagesDone: 1240,
  structureConversations: 96,
  ...overrides,
});

describe("structureView", () => {
  it("says how far the sorting has got", () => {
    expect(structureView(row())).toEqual(
      Option.some({
        kind: "running",
        text: "Sorting chat into conversations: 1,240 of 3,820 messages",
      }),
    );
    expect(structureView(row({ structureStatus: "queued", structureMessagesDone: 0 }))).toEqual(
      Option.some({
        kind: "running",
        text: "Sorting chat into conversations: 0 of 3,820 messages",
      }),
    );
  });

  it("sums up a finished import", () => {
    expect(
      structureView(
        row({
          structureStatus: "completed",
          structureMessagesDone: 3820,
          structureConversations: 212,
        }),
      ),
    ).toEqual(Option.some({ kind: "done", text: "Sorted 3,820 messages into 212 conversations" }));
    expect(
      structureView(
        row({
          structureStatus: "completed",
          structureMessagesTotal: 12,
          structureMessagesDone: 12,
          structureConversations: 1,
        }),
      ),
    ).toEqual(Option.some({ kind: "done", text: "Sorted 12 messages into 1 conversation" }));
  });

  it("never counts past the total", () => {
    expect(
      Option.map(structureView(row({ structureMessagesDone: 3900 })), ({ text }) => text),
    ).toEqual(Option.some("Sorting chat into conversations: 3,820 of 3,820 messages"));
  });

  it("shows nothing for an archive import, an import with nothing to sort or a skipped one", () => {
    expect(structureView(row({ historyMode: "archive" }))).toEqual(Option.none());
    expect(structureView(row({ structureMessagesTotal: 0 }))).toEqual(Option.none());
    expect(structureView(row({ structureStatus: "skipped" }))).toEqual(Option.none());
    expect(structureView(row({ structureStatus: "idle" }))).toEqual(Option.none());
  });
});
