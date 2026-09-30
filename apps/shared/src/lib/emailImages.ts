import { Schema } from "effect";

export const EMAIL_NO_INITIALS = "-";

export const EMAIL_FACE_PIXELS = 112;

export const EMAIL_WORKSPACE_PIXELS = 96;

// i18n-ignore: HTTP Cache-Control header value
export const EMAIL_IMAGE_CACHE_CONTROL = "public, max-age=31536000, immutable";

export const EmailSeed = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,64}$/u));

export const EmailInitials = Schema.Union(
  Schema.Literal(EMAIL_NO_INITIALS),
  Schema.String.pipe(Schema.pattern(/^[\p{L}\p{M}\p{N}]{1,4}$/u)),
);
