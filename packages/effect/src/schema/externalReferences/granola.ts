import type { ExternalReferenceProvider } from "./types";
import { Option, Schema } from "effect";
import { ExternalReferenceDisplayFields } from "./common";

const GRANOLA_URL_MAX_LENGTH = 4096;
const GRANOLA_UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const GRANOLA_NOTE_ID_PATTERN = /^not_[A-Za-z0-9]{14}$/u;
const GRANOLA_NOTE_PATH = /^\/d\/(not_[A-Za-z0-9]{14})\/?$/u;
const GRANOLA_DOCUMENT_PATH = new RegExp(`^/d/(${GRANOLA_UUID})/?$`, "u");
const GRANOLA_SHARE_TOKEN_PATH = new RegExp(`^/t/(${GRANOLA_UUID})-[0-9a-z]+/?$`, "u");
const GRANOLA_BARE_SHARE_TOKEN_PATH = new RegExp(`^/t/(${GRANOLA_UUID})/?$`, "u");

export const GRANOLA_HOST = /^(?:[a-z0-9-]+\.)*granola\.ai$/u;

export const GRANOLA_NOTE_URL_ORIGIN = "https://notes.granola.ai";

export const GRANOLA_SHARE_URL_PREFIX = `${GRANOLA_NOTE_URL_ORIGIN}/d/`;

export const granolaShareUrl = (id: string) => `${GRANOLA_SHARE_URL_PREFIX}${id}`;

export const GRANOLA_SHARE_TOKEN_URL_PREFIX = `${GRANOLA_NOTE_URL_ORIGIN}/t/`;

export const granolaShareTokenUrl = (shareToken: string) =>
  `${GRANOLA_SHARE_TOKEN_URL_PREFIX}${shareToken}`;

export const isGranolaNoteIdentifier = (value: string) => GRANOLA_NOTE_ID_PATTERN.test(value);

const granolaDocumentIdOfPath = (pathname: string) =>
  (GRANOLA_DOCUMENT_PATH.exec(pathname) ?? GRANOLA_SHARE_TOKEN_PATH.exec(pathname))?.[1];

const granolaResourceOfPath = (pathname: string) => {
  const note = GRANOLA_NOTE_PATH.exec(pathname)?.[1];
  if (note) return { kind: "note" as const, identifier: note, url: granolaShareUrl(note) };

  const lowered = pathname.toLowerCase();
  const document = granolaDocumentIdOfPath(lowered);
  if (document)
    return { kind: "note" as const, identifier: document, url: granolaShareUrl(document) };

  const share = GRANOLA_BARE_SHARE_TOKEN_PATH.exec(lowered)?.[1];

  return share
    ? { kind: "share" as const, identifier: share, url: granolaShareTokenUrl(share) }
    : undefined;
};

export const parseGranolaReferenceUrl = (value: string) => {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: URL parsing must reject characters that URL normalizes away.
  if (/[\\\u0000- \u007f-\u009f]/.test(value) || value.length > GRANOLA_URL_MAX_LENGTH) return;

  try {
    const url = new URL(value);
    if (
      (url.protocol !== "https:" && url.protocol !== "http:") ||
      !GRANOLA_HOST.test(url.hostname) ||
      url.port ||
      url.username ||
      url.password
    )
      return;

    const resource = granolaResourceOfPath(url.pathname);

    return resource ? { provider: "granola" as const, ...resource } : undefined;
  } catch {
    return;
  }
};

const granolaLocation = Option.liftThrowable(
  (value: string) => new URL(value, GRANOLA_NOTE_URL_ORIGIN),
);

export const parseGranolaDocumentUrl = (value: string) =>
  Option.flatMap(granolaLocation(value), (url) =>
    Option.fromNullable(
      GRANOLA_HOST.test(url.hostname)
        ? granolaDocumentIdOfPath(url.pathname.toLowerCase())
        : undefined,
    ),
  );

interface GranolaReferenceTargetIdentity {
  readonly provider: string;
  readonly kind: string;
  readonly identifier: string;
  readonly url: string;
}

const matchesGranolaReferenceTarget = (target: GranolaReferenceTargetIdentity) => {
  const parsed = parseGranolaReferenceUrl(target.url);

  return (
    parsed !== undefined &&
    parsed.provider === target.provider &&
    parsed.kind === target.kind &&
    parsed.identifier === target.identifier &&
    parsed.url === target.url
  );
};

const GranolaTargetBaseFields = {
  provider: Schema.Literal("granola"),
  identifier: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256)),
  url: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(GRANOLA_URL_MAX_LENGTH)),
};

export const GranolaNoteReferenceTarget = Schema.Struct({
  ...GranolaTargetBaseFields,
  kind: Schema.Literal("note"),
}).pipe(Schema.filter(matchesGranolaReferenceTarget));

export const GranolaShareReferenceTarget = Schema.Struct({
  ...GranolaTargetBaseFields,
  kind: Schema.Literal("share"),
}).pipe(Schema.filter(matchesGranolaReferenceTarget));

export const GranolaReferenceTarget = Schema.Union(
  GranolaNoteReferenceTarget,
  GranolaShareReferenceTarget,
);

export type GranolaReferenceTarget = typeof GranolaReferenceTarget.Type;

const GranolaBoundedText = Schema.String.pipe(Schema.maxLength(256));

const GranolaTimestamp = Schema.String.pipe(Schema.maxLength(64));

const GranolaMinutes = Schema.Number.pipe(Schema.finite(), Schema.nonNegative());

export const GranolaReferenceAttendee = Schema.Struct({
  name: Schema.NullOr(GranolaBoundedText),
  email: Schema.optional(GranolaBoundedText),
});

export type GranolaReferenceAttendee = typeof GranolaReferenceAttendee.Type;

export const GranolaMeetingFields = {
  noteId: Schema.optional(GranolaBoundedText),
  documentId: Schema.optional(GranolaBoundedText),
  folderIds: Schema.optional(Schema.Array(GranolaBoundedText)),
  folderNames: Schema.optional(Schema.Array(GranolaBoundedText).pipe(Schema.maxItems(50))),
  attendees: Schema.optional(Schema.Array(GranolaReferenceAttendee).pipe(Schema.maxItems(50))),
  calendarTitle: Schema.optional(Schema.NullOr(GranolaBoundedText)),
  startedAt: Schema.optional(Schema.NullOr(GranolaTimestamp)),
  durationMinutes: Schema.optional(Schema.NullOr(GranolaMinutes)),
  transcriptAvailable: Schema.optional(Schema.Boolean),
};

export const GranolaReferenceDetails = Schema.Struct({
  provider: Schema.Literal("granola"),
  ...ExternalReferenceDisplayFields,
  ...GranolaMeetingFields,
  ownerName: Schema.optional(Schema.NullOr(GranolaBoundedText)),
});

export type GranolaReferenceDetails = typeof GranolaReferenceDetails.Type;

export const GRANOLA_REFERENCE_PROVIDER = {
  name: "granola",
  parseUrl: parseGranolaReferenceUrl,
  parseIdentifier: () => undefined,
} satisfies ExternalReferenceProvider<GranolaReferenceTarget>;
