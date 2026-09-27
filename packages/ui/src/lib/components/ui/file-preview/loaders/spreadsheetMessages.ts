import { Schema } from "effect";

export const SpreadsheetRequest = Schema.Struct({ bytes: Schema.Uint8ArrayFromSelf });

export const SheetReply = Schema.Struct({
  name: Schema.String,
  rows: Schema.Array(Schema.Array(Schema.String)),
  truncated: Schema.Boolean,
});

export const WorkbookReply = Schema.Union(
  Schema.Struct({ sheets: Schema.Array(SheetReply) }),
  Schema.Struct({ error: Schema.Literal("decode") }),
);
