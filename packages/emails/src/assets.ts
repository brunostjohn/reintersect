import type { EmailBrandAsset } from "#types";

export type EmailColorScheme = "light" | "dark";

export const EMAIL_NO_INITIALS = "-";

const PERSON_INITIALS_LIMIT = 2;

const WORKSPACE_INITIALS_LIMIT = 2;

const INITIAL_CHARACTER = /[\p{L}\p{N}]/u;

export const emailAssetUrl = (origin: string, file: string) =>
  new URL(`/email/${file}`, origin).toString();

interface EmailBrandUrlOptions {
  readonly origin: string;
  readonly asset: EmailBrandAsset;
  readonly scheme: EmailColorScheme;
}

export const emailBrandUrl = ({ origin, asset, scheme }: EmailBrandUrlOptions) =>
  emailAssetUrl(origin, `${asset}-${scheme}.png`);

export const emailFontUrl = (origin: string, weight: number) =>
  emailAssetUrl(origin, `geist-${weight}.woff2`);

export const emailPersonInitials = (name: string) =>
  name
    .split(/\s+/u)
    .map((word) => Array.from(word).find((character) => INITIAL_CHARACTER.test(character)))
    .filter((initial) => initial !== undefined)
    .slice(0, PERSON_INITIALS_LIMIT)
    .join("")
    .toUpperCase();

export const emailWorkspaceInitials = (name: string) =>
  Array.from(name)
    .filter((character) => INITIAL_CHARACTER.test(character))
    .slice(0, WORKSPACE_INITIALS_LIMIT)
    .join("")
    .toUpperCase();

interface EmailTileUrlOptions {
  readonly origin: string;
  readonly seed: string;
  readonly initials: string;
}

const emailTileUrl = (
  kind: "face" | "workspace",
  { origin, seed, initials }: EmailTileUrlOptions,
) =>
  emailAssetUrl(
    origin,
    `${kind}/${encodeURIComponent(seed)}/${encodeURIComponent(initials || EMAIL_NO_INITIALS)}.png`,
  );

interface EmailNamedTileOptions {
  readonly origin: string;
  readonly seed: string;
  readonly name: string;
}

export const emailFaceUrl = ({ origin, seed, name }: EmailNamedTileOptions) =>
  emailTileUrl("face", { origin, seed, initials: emailPersonInitials(name) });

export const emailWorkspaceTileUrl = ({ origin, seed, name }: EmailNamedTileOptions) =>
  emailTileUrl("workspace", { origin, seed, initials: emailWorkspaceInitials(name) });
