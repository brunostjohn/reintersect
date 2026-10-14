import { Array, Config, Option, Redacted } from "effect";

export const structuringExportSettings = Config.all({
  optOuts: Config.array(Config.string(), "STRUCTURING_EXPORT_ORG_OPT_OUTS").pipe(
    Config.withDefault([]),
    Config.map((ids) =>
      Array.dedupe(
        Array.filter(
          Array.map(ids, (id) => id.trim()),
          (id) => id !== "",
        ),
      ),
    ),
  ),
  hmacSecret: Config.option(Config.redacted("STRUCTURING_EXPORT_HMAC_SECRET")).pipe(
    Config.map((secret) => Option.filter(secret, (value) => Redacted.value(value).trim() !== "")),
  ),
});

export type StructuringExportSettings = Config.Config.Success<typeof structuringExportSettings>;
