import { cdnPrefixesForStage } from "@reintersect/effect/imageVariants";
import { Config } from "effect";

export const knownCdnPrefixes = Config.string("APP_STAGE").pipe(
  Config.withDefault("development"),
  Config.map(cdnPrefixesForStage),
);
