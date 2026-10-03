import type { AddressResolution, CodingPreviewRow } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { PreviewPath } from "@reintersect/effect/previewUrls";
import { Option, Schema } from "effect";
import { clampTabTitle } from "$lib/components/agents/panel/tabTitles";
import { previewLink } from "$lib/components/agents/previewLink";

type AddressPreview = Pick<CodingPreviewRow, "id" | "hostname" | "port">;

export interface ResolveAddressOptions {
  readonly input: string;
  readonly currentPreviewId: string | null;
  readonly previews: ReadonlyArray<AddressPreview>;
}

export interface PreviewFrameUrlOptions {
  readonly hostname: string;
  readonly path: string;
  readonly dashboard: URL;
}

export const ROOT_PATH = "/";

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//iu;

const LOOPBACK_HOSTNAME = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/iu;

const PORT_SUFFIX = /:\d+$/u;

const WEB_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:"]);

export const isPreviewPath = Schema.is(PreviewPath);

const parseUrl = Option.liftThrowable((href: string) => new URL(href));

const namesHost = (text: string, previews: ReadonlyArray<AddressPreview>) => {
  const [authority = ""] = text.split("/");
  const host = authority.replace(PORT_SUFFIX, "");

  return LOOPBACK_HOSTNAME.test(host) || previews.some(({ hostname }) => hostname === host);
};

const toPath = (path: string, previewId: string | null): AddressResolution =>
  previewId !== null && isPreviewPath(path)
    ? { type: "preview", previewId, path }
    : { type: "invalid" };

const fromUrl = (url: URL, previews: ReadonlyArray<AddressPreview>): AddressResolution => {
  const preview = previews.find(
    ({ hostname, port }) =>
      hostname === url.hostname ||
      (LOOPBACK_HOSTNAME.test(url.hostname) && String(port) === url.port),
  );

  if (!WEB_PROTOCOLS.has(url.protocol)) return { type: "invalid" };
  if (preview === undefined) {
    return LOOPBACK_HOSTNAME.test(url.hostname)
      ? { type: "invalid" }
      : { type: "external", href: url.href };
  }

  return toPath(`${url.pathname}${url.search}${url.hash}`, preview.id);
};

export const resolveAddress = ({
  input,
  currentPreviewId,
  previews,
}: ResolveAddressOptions): AddressResolution => {
  const text = input.trim();
  const absolute = SCHEME.test(text);

  if (text === "") return toPath(ROOT_PATH, currentPreviewId);
  if (!(absolute || text.startsWith("//") || namesHost(text, previews))) {
    return toPath(text.startsWith("/") ? text : `/${text}`, currentPreviewId);
  }

  return Option.match(parseUrl(absolute ? text : `https://${text.replace(/^\/\//u, "")}`), {
    onNone: (): AddressResolution => ({ type: "invalid" }),
    onSome: (url) => fromUrl(url, previews),
  });
};

export const previewFrameUrl = ({ hostname, path, dashboard }: PreviewFrameUrlOptions) => {
  const origin = previewLink(hostname, dashboard);

  if (origin === undefined || !isPreviewPath(path)) return undefined;

  return parseUrl(`${origin}${path}`).pipe(
    Option.filter((url) => url.origin === origin),
    Option.map((url) => url.href),
    Option.getOrUndefined,
  );
};

export const previewLabel = ({ name, port }: Pick<CodingPreviewRow, "name" | "port">) =>
  name ?? m.agents_panel_browser_port({ port });

export const previewTabTitle = (preview: Pick<CodingPreviewRow, "name" | "port">) =>
  clampTabTitle({ text: previewLabel(preview), fallback: m.agents_panel_browser_label() });
