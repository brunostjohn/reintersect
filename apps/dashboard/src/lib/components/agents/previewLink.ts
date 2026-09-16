import { isPreviewHostname, PREVIEW_ROOTS } from "@reintersect/effect/previewUrls";
import { Option } from "effect";

const LOCAL_DASHBOARD = /^dashboard\.(.+\.reintersect\.local)$/u;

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

export const previewContinuation = (preview: string | null, dashboard: URL) =>
  Option.fromNullable(preview).pipe(
    Option.flatMap(Option.liftThrowable((value: string) => new URL(value))),
    Option.filter((url) => previewLink(url.hostname, dashboard) === url.origin),
    Option.map((url) => url.href),
    Option.getOrUndefined,
  );
