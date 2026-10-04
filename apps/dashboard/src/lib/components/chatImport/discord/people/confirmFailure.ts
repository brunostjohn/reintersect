import { m } from "@reintersect/copy/messages";
import { Option, Schema } from "effect";

const UnmatchablePairing = Schema.Struct({
  _tag: Schema.Literal("EffectQueryFailure"),
  failure: Schema.Struct({
    _tag: Schema.Literal("ChatImportStateError"),
    expected: Schema.Literal("matchable person"),
  }),
});

export const pairingFailureLine = (error: unknown) =>
  Schema.decodeUnknownOption(UnmatchablePairing)(error).pipe(
    Option.map(() => m.chat_import_discord_people_pairing_failed()),
  );
