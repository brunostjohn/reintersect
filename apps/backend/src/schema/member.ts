import { Schema } from "effect";

export const MemberProfileNameSchema = Schema.Trim.pipe(Schema.nonEmptyString());
