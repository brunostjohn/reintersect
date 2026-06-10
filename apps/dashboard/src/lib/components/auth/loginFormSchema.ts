import { Schema } from "effect";

const isValidEmail = (s: string) => {
  const trimmed = s.trim();
  if (!trimmed) return false;

  if (trimmed.length > 254 || trimmed.length < 3) return false;

  const parts = trimmed.split("@");
  if (parts.length !== 2) return false;

  const [localPart, domain] = parts;
  if (localPart.length > 64) return false;

  const domainParts = domain.split(".");
  if (domainParts.length < 2) return false;
  if (!domainParts.every((part) => part.length < 63)) return false;

  return /^[-!#$%&'*+/0-9=?A-Z^_a-z{|}~](\.?[-!#$%&'*+/0-9=?A-Z^_a-z`{|}~])*@[a-zA-Z0-9](-*\.?[a-zA-Z0-9])*\.[a-zA-Z](-?[a-zA-Z0-9])+$/.test(
    trimmed,
  );
};

export const LoginFormSchema = Schema.Struct({
  email: Schema.String.annotations({
    default: "",
  }).pipe(
    Schema.filter((s) => s.trim().length > 0, { message: () => "Please enter your email address" }),
    Schema.filter(isValidEmail, { message: () => "Please enter a valid email address" }),
  ),
});

export type LoginFormSchemaType = Schema.Schema.Type<typeof LoginFormSchema>;
