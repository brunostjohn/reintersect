import { isPreviewHostname, PREVIEW_ROOTS, PreviewPath } from "@reintersect/effect/previewUrls";
import { Option, Schema } from "effect";

const LOCAL_DASHBOARD = /^dashboard\.(.+\.reintersect\.local)$/u;

const parseUrl = Option.liftThrowable((href: string) => new URL(href));

export const isPreviewPath = Schema.is(PreviewPath);

const previewRoot = (dashboard: URL) => {
  const local = LOCAL_DASHBOARD.exec(dashboard.hostname)?.[1];

  if (local !== undefined) return `previews.${local}`;

  return dashboard.hostname === "app.reintersect.com"
    ? PREVIEW_ROOTS.production
    : PREVIEW_ROOTS.staging;
};

export const previewLink = (hostname: string, dashboard: URL) => {
  const port =
    LOCAL_DASHBOARD.test(dashboard.hostname) && dashboard.port ? `:${dashboard.port}` : "";

  return isPreviewHostname(hostname, previewRoot(dashboard))
    ? `https://${hostname}${port}`
    : undefined;
};

interface PreviewPageUrlOptions {
  readonly hostname: string;
  readonly path: string;
  readonly dashboard: URL;
}

export const previewPageUrl = ({ hostname, path, dashboard }: PreviewPageUrlOptions) => {
  const origin = previewLink(hostname, dashboard);

  if (origin === undefined || !isPreviewPath(path)) return undefined;

  return parseUrl(`${origin}${path}`).pipe(
    Option.filter((url) => url.origin === origin),
    Option.map((url) => url.href),
    Option.getOrUndefined,
  );
};
