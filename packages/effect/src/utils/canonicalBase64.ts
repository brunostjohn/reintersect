import { Option } from "effect";

export const canonicalBase64 = (encoded: string) =>
  Option.liftPredicate(
    Buffer.from(encoded, "base64"),
    (bytes) => bytes.toString("base64") === encoded,
  );
