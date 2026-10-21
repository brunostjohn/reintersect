import type { PassportVoice } from "./types";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { passportVoice } from "./voice";

const PUBLIC = passportVoice("public", "Mira");

const APP = passportVoice("app", "Mira");

const linesOf = (voice: PassportVoice) => [
  voice.close,
  voice.storyLabel,
  voice.mapLabel,
  voice.posterLabel("March 2025"),
  voice.timelapseTitle,
  voice.peopleTitle,
  voice.territoryTitle,
  voice.territoryNumeral,
  voice.decisionsShaped,
  voice.decisionsOwned,
  voice.decisionsKept,
  voice.countLine({ count: 12, total: 40 }),
];

describe("passportVoice", () => {
  it("speaks about the sharer by first name in public", () => {
    expect(PUBLIC).toMatchObject({
      close: "Close Mira's passport",
      storyLabel: "Mira's passport story",
      mapLabel: "Map of Mira's passport",
      timelapseTitle: "From Mira's first day",
      peopleTitle: "Mira's people",
      territoryTitle: "Mira's territory",
      territoryNumeral: "Things in Mira's territory",
      decisionsShaped: "Decisions shaped",
      decisionsOwned: "Actions owned",
      decisionsKept: "Promises kept",
    });
    expect(PUBLIC.posterLabel("March 2025")).toBe(
      "Mira's passport: everything around them in Reintersect since March 2025",
    );
    expect(PUBLIC.countLine({ count: 12, total: 40 })).toBe("12 of 40 things involve Mira");
  });

  it("never says you or your in public", () => {
    for (const line of linesOf(PUBLIC)) expect(line).not.toMatch(/\byou(rs?)?\b/i);
  });

  it("keeps the app copy unchanged", () => {
    expect(linesOf(APP)).toEqual([
      m.passport_close(),
      m.passport_story_label(),
      m.passport_map_label(),
      m.passport_poster_label({ date: "March 2025" }),
      m.passport_timelapse_title(),
      m.passport_chapter_people_title(),
      m.passport_chapter_territory_title(),
      m.passport_chapter_territory_numeral(),
      m.passport_decisions_shaped(),
      m.passport_decisions_owned(),
      m.passport_decisions_kept(),
      m.passport_map_yours_count({ count: 12, total: 40 }),
    ]);
  });
});
