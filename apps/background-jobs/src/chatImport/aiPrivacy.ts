import type { ChatImportProvider } from "#chatImport/types";
import { AiPrivacyMode } from "@reintersect/effect/services";
import { Effect } from "effect";

export const withImportAiPrivacy =
  (provider: ChatImportProvider | null) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.locallyWith(
      effect,
      AiPrivacyMode,
      (privacyMode) => privacyMode || provider === "discord",
    );
