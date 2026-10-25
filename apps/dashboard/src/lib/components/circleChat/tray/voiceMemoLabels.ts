import type { VoiceItemView, VoiceSpeakerView } from "./types";
import { m } from "@reintersect/copy/messages";

export const speakerLabel = ({ state, name, number }: VoiceSpeakerView) => {
  if (name === null) return m.voice_memos_voice_number({ number });
  if (state === "named") return name;
  if (state === "probable") return m.voice_memos_voice_probably({ name });

  return m.voice_memos_voice_number({ number });
};

export const itemKindLabel = ({ kind }: VoiceItemView) =>
  kind === "action" ? m.voice_memos_kind_action() : m.voice_memos_kind_ask();

export const itemPersonLabel = ({ kind, person }: VoiceItemView) => {
  if (person === undefined) return null;
  if (kind === "action") return speakerLabel(person);
  if (person.state === "probable" && person.name !== null) {
    return m.voice_memos_item_for_probably({ name: person.name });
  }

  return m.voice_memos_item_for({ name: speakerLabel(person) });
};
