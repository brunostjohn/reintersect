import type { PublicStoryMemoLineWire, PublicStoryMemoTurn, PublicStoryMemoWire } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

const sameVoice = (left: PublicStoryMemoLineWire, right: PublicStoryMemoLineWire) =>
  left.speaker === right.speaker && left.probable === right.probable;

const speakerName = ({ speaker, probable }: PublicStoryMemoLineWire) =>
  probable ? m.voice_memos_voice_probably({ name: speaker }) : speaker;

const turnOf = (
  lines: Array.NonEmptyReadonlyArray<PublicStoryMemoLineWire>,
  key: number,
): PublicStoryMemoTurn => ({
  key,
  speaker: speakerName(Array.headNonEmpty(lines)),
  text: Array.join(
    Array.map(lines, ({ text }) => text.trim()),
    " ",
  ),
});

export const storyMemoTurns = ({ lines }: PublicStoryMemoWire) =>
  Array.match(lines, {
    onEmpty: (): ReadonlyArray<PublicStoryMemoTurn> => [],
    onNonEmpty: (spoken) => Array.map(Array.groupWith(spoken, sameVoice), turnOf),
  });
