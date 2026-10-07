import { Schema } from "effect";
import * as publicEnv from "$env/static/public";

export const { PUBLIC_KLIPY_API_KEY: KLIPY_API_KEY } = Schema.decodeUnknownSync(
  Schema.Struct({
    PUBLIC_KLIPY_API_KEY: Schema.optionalWith(Schema.String, { default: () => "" }),
  }),
)(publicEnv);
