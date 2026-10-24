import type { CircleAgentEvalFixture, CircleAgentEvalImageFile } from "#evals/circleAgent/types";
import { Array, Match, Option, String } from "effect";
import {
  askerIdOf,
  requestTextOf,
  roomReactions,
  roomTexts,
  roomUsesEmoji,
} from "#evals/circleAgent/room";
import { canPin, MESSAGE_OUTCOME_TOOL_NAMES } from "#evals/circleAgent/toolNames";
import { countEmoji } from "#voice/check";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47];

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

const check = (failed: boolean, message: string) => (failed ? [message] : []);

const repeats = (values: ReadonlyArray<string>) => Array.dedupe(values).length !== values.length;

const startsWith = (bytes: Uint8Array, signature: ReadonlyArray<number>) =>
  Array.every(signature, (byte, index) => bytes[index] === byte);

const imageFileMatches = ({ mediaType, bytes }: CircleAgentEvalImageFile) =>
  Match.value(mediaType).pipe(
    Match.when("image/png", () => startsWith(bytes, PNG_SIGNATURE)),
    Match.when("image/jpeg", () => startsWith(bytes, JPEG_SIGNATURE)),
    Match.exhaustive,
  );

const rosterProblems = ({ input, expected }: CircleAgentEvalFixture) => {
  const ids = Array.map(input.roster, ({ id }) => id);
  const asker = askerIdOf(input);

  return [
    ...check(repeats(ids), "repeats a roster id"),
    ...check(repeats(Array.map(input.roster, ({ name }) => name)), "repeats a roster name"),
    ...check(
      ids.length > 0 && Option.exists(asker, (id) => !Array.contains(ids, id)),
      "the roster must list the member who asks",
    ),
    ...Array.flatMap(expected.mentions ?? [], (id) => [
      ...check(!Array.contains(ids, id), `expects a mention of ${id}, who is not in the roster`),
      ...check(Option.contains(asker, id), "expects a mention of the member who asks"),
    ]),
  ];
};

const emojiProblems = ({ input, expected }: CircleAgentEvalFixture) => [
  ...Array.flatMap(roomReactions(input), (emoji) =>
    check(countEmoji(emoji) !== 1, `the reaction ${emoji} is not one emoji or :shortcode:`),
  ),
  ...check(
    repeats(Array.flatMap(input.customEmoji, ({ name, aliases }) => [name, ...aliases])),
    "repeats a custom emoji name or alias",
  ),
  ...check(
    expected.emoji === "some" && !roomUsesEmoji(input),
    "expects emoji in a room that uses none",
  ),
];

const materialText = ({ input }: CircleAgentEvalFixture) =>
  String.toLowerCase(
    [
      ...roomTexts(input),
      ...Array.map(input.memories, ({ text }) => text),
      JSON.stringify([input.toolResults, input.connections]),
    ].join("\n"),
  );

const imageProblems = (fixture: CircleAgentEvalFixture) => {
  const { input, expected, imageFiles } = fixture;
  const material = materialText(fixture);

  return [
    ...check(
      repeats(Array.map(input.images, ({ assetId }) => assetId)),
      "repeats an image asset id",
    ),
    ...Array.flatMap(input.images, ({ assetId }) =>
      check(
        !requestTextOf(input).includes(`<Image assetId="${assetId}"`),
        `the message does not carry the image ${assetId}`,
      ),
    ),
    ...Array.flatMap(imageFiles, (file) =>
      check(!imageFileMatches(file), `the file for ${file.assetId} is not ${file.mediaType}`),
    ),
    ...check(imageFiles.length !== input.images.length, "an image file was not loaded"),
    ...Array.flatMap(input.images.length > 0 ? (expected.answerIncludes ?? []) : [], (phrase) =>
      check(
        material.includes(String.toLowerCase(phrase)),
        `"${phrase}" appears in the text, so the answer does not need the image`,
      ),
    ),
  ];
};

export const roomProblems = (fixture: CircleAgentEvalFixture) => [
  ...rosterProblems(fixture),
  ...emojiProblems(fixture),
  ...imageProblems(fixture),
  ...check(
    (fixture.expected.pins ?? 0) > 0 && !canPin(fixture.input.role),
    "expects a pin from a member who cannot pin",
  ),
  ...check(
    (fixture.expected.emoji !== undefined ||
      fixture.expected.mentions !== undefined ||
      fixture.expected.answerIncludes !== undefined ||
      fixture.expected.answerExcludes !== undefined ||
      fixture.expected.visuals !== undefined) &&
      !Array.contains(MESSAGE_OUTCOME_TOOL_NAMES, fixture.expected.routing),
    "a message expectation needs a Reply, StartChat or OpenSharedConversation routing",
  ),
];
