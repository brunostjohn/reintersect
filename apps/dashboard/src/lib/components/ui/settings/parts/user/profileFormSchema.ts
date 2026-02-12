import { Schema } from "effect";
import { TrimmedNonEmpty } from "$lib/schemas";

export const ProfileFormSchema = Schema.Struct({
  firstName: TrimmedNonEmpty.annotations({
    default: "",
  }),
  lastName: TrimmedNonEmpty.annotations({ default: "" }),
  email: Schema.String.annotations({
    default: "",
  }).pipe(
    Schema.filter((s) =>
      // im not fucking with a known good regex
      // eslint-disable-next-line no-useless-escape
      /^[-!#$%&'*+\/0-9=?A-Z^_a-z{|}~](\.?[-!#$%&'*+\/0-9=?A-Z^_a-z`{|}~])*@[a-zA-Z0-9](-*\.?[a-zA-Z0-9])*\.[a-zA-Z](-?[a-zA-Z0-9])+$/.test(
        s.trim(),
      ),
    ),
    Schema.minLength(1),
    Schema.maxLength(254),
    Schema.filter((s) => {
      const parts = s.trim().split("@");
      const domainParts = parts[1].split(".");
      return (
        parts.length === 2 &&
        parts[0].length < 64 &&
        domainParts.length > 1 &&
        domainParts.every((part) => part.length < 63)
      );
    }),
  ),
});
export type ProfileForm = Schema.Schema.Type<typeof ProfileFormSchema>;

export const WorkspaceProfileFormSchema = Schema.Struct({
  subtitle: Schema.String.annotations({ default: "" }),
});
export type WorkspaceProfileForm = Schema.Schema.Type<typeof WorkspaceProfileFormSchema>;
