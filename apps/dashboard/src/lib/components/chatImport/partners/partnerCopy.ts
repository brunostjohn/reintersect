import type { ConnectNote, PartnerIdentity } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export const partnerName = ({ name, others }: Pick<PartnerIdentity, "name" | "others">) => {
  const shown = name ?? m.chat_import_partners_unknown();

  return others > 0 ? m.chat_import_partners_with_others({ name: shown, count: others }) : shown;
};

export const connectNoteLine = (note: ConnectNote) =>
  Match.value(note).pipe(
    Match.when("shares", () => m.chat_import_connect_note_shares()),
    Match.when("folded", () => m.chat_import_connect_note_folded()),
    Match.when("left", () => m.chat_import_connect_note_left()),
    Match.exhaustive,
  );

export const partnersCtaLabel = (count: number) =>
  count > 0
    ? m.chat_import_partners_connect_cta({ count })
    : m.chat_import_partners_continue_without();
