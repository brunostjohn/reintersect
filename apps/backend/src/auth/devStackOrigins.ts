interface DevStackOriginOptions {
  readonly appUrl: string;
  readonly backendUrl: string;
}

const NATIVE_DEV_ORIGINS = [
  "com.reintersect.desktop://",
  "com.reintersect.mobile://",
  "app://",
  "app://-",
  "exp://",
  "exp://**",
] as const;

const STACK_DASHBOARD_HOST = /^dashboard\.([a-z0-9]+(?:-[a-z0-9]+)*)\.reintersect\.localhost$/u;

export const resolveDevStackCookieDomain = ({ appUrl, backendUrl }: DevStackOriginOptions) => {
  try {
    const dashboard = new URL(appUrl);
    const backend = new URL(backendUrl);
    const stackSlug = STACK_DASHBOARD_HOST.exec(dashboard.hostname)?.[1];

    if (!stackSlug) return;
    if (dashboard.protocol !== "https:" || backend.protocol !== "https:") return;
    if (dashboard.port !== "1355" || backend.port !== "1355") return;
    if (backend.hostname !== `api.${stackSlug}.reintersect.localhost`) return;

    return `${stackSlug}.reintersect.localhost`;
  } catch {
    return undefined;
  }
};

export const resolveDevStackTrustedOrigins = (options: DevStackOriginOptions) =>
  resolveDevStackCookieDomain(options) ? [options.appUrl, ...NATIVE_DEV_ORIGINS] : undefined;
