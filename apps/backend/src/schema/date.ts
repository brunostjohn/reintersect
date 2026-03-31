import { Schema } from "effect";

export const DateOrDateString = Schema.Union(Schema.Date, Schema.DateFromSelf).annotations({
  jsonSchema: {
    type: "string",
  },
});
