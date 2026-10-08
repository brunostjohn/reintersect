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
  "exp+reintersect://",
  "exp+reintersect://**",
] as const;

const STACK_DASHBOARD_HOST = /^dashboard\.([a-z0-9]+(?:-[a-z0-9]+)*\.reintersect\.local)$/u;

export const resolveDevStackCookieDomain = ({ appUrl, backendUrl }: DevStackOriginOptions) => {
  try {
    const dashboard = new URL(appUrl);
    const backend = new URL(backendUrl);
    const stackDomain = STACK_DASHBOARD_HOST.exec(dashboard.hostname)?.[1];

    if (!stackDomain) return;
    if (dashboard.protocol !== "https:" || backend.protocol !== "https:") return;
    if (dashboard.port !== "1355" || backend.port !== "1355") return;
    if (backend.hostname !== `api.${stackDomain}`) return;

    return stackDomain;
  } catch {
    return undefined;
  }
};

export const resolveDevStackTrustedOrigins = (options: DevStackOriginOptions) =>
  resolveDevStackCookieDomain(options) ? [options.appUrl, ...NATIVE_DEV_ORIGINS] : undefined;
