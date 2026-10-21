import type { PassportVariant, PassportVoice } from "./types";
import { m } from "@reintersect/copy/messages";

const appVoice = () =>
  ({
    close: m.passport_close(),
    storyLabel: m.passport_story_label(),
    mapLabel: m.passport_map_label(),
    posterLabel: (date) => m.passport_poster_label({ date }),
    timelapseTitle: m.passport_timelapse_title(),
    peopleTitle: m.passport_chapter_people_title(),
    territoryTitle: m.passport_chapter_territory_title(),
    territoryNumeral: m.passport_chapter_territory_numeral(),
    decisionsShaped: m.passport_decisions_shaped(),
    decisionsOwned: m.passport_decisions_owned(),
    decisionsKept: m.passport_decisions_kept(),
    countLine: (count) => m.passport_map_yours_count(count),
  }) satisfies PassportVoice;

const publicVoice = (name: string) =>
  ({
    close: m.passport_public_close({ name }),
    storyLabel: m.passport_public_story_label({ name }),
    mapLabel: m.passport_public_map_label({ name }),
    posterLabel: (date) => m.passport_public_poster_label({ name, date }),
    timelapseTitle: m.passport_public_timelapse_title({ name }),
    peopleTitle: m.passport_public_people_title({ name }),
    territoryTitle: m.passport_public_territory_title({ name }),
    territoryNumeral: m.passport_public_territory_numeral({ name }),
    decisionsShaped: m.passport_public_decisions_shaped(),
    decisionsOwned: m.passport_public_decisions_owned(),
    decisionsKept: m.passport_public_decisions_kept(),
    countLine: (count) => m.passport_public_count({ ...count, name }),
  }) satisfies PassportVoice;

export const passportVoice = (variant: PassportVariant, name: string) =>
  variant === "public" ? publicVoice(name) : appVoice();
