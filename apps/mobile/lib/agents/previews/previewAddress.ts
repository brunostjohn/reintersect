import type { AddressResolution, CodingPreviewRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { isPreviewPath } from "./previewLink";

type AddressPreview = Pick<CodingPreviewRow, "id" | "hostname" | "port">;

export interface ResolveAddressOptions {
  readonly input: string;
  readonly currentPreviewId: string | null;
  readonly previews: ReadonlyArray<AddressPreview>;
}

export const ROOT_PATH = "/";

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//iu;

const LOOPBACK_HOSTNAME = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/iu;

const PORT_SUFFIX = /:\d+$/u;

const WEB_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:"]);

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

export const previewLabel = ({ name, port }: Pick<CodingPreviewRow, "name" | "port">) =>
  name ?? m.agents_panel_browser_port({ port });
