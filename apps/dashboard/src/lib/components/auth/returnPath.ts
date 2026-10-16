import { Array, Option } from "effect";

export const RETURN_PATH_PARAM = "returnTo";

const RETURN_PATH_ROUTES = ["/apps/install", "/cli"];

const RETURN_PATH_BASE = "https://return-path.invalid";

const UNSAFE_RETURN_PATH = /[\\\p{Cc}\s]/u;

const isReturnRoute = (pathname: string) =>
  Array.some(RETURN_PATH_ROUTES, (route) => pathname === route || pathname.startsWith(`${route}/`));

export const safeReturnPath = (value: string | null | undefined) =>
  Option.fromNullable(value).pipe(
    Option.filter(
      (path) => path.startsWith("/") && !path.startsWith("//") && !UNSAFE_RETURN_PATH.test(path),
    ),
    Option.flatMap(Option.liftThrowable((path: string) => new URL(path, RETURN_PATH_BASE))),
    Option.filter((url) => url.origin === RETURN_PATH_BASE && isReturnRoute(url.pathname)),
    Option.map((url) => `${url.pathname}${url.search}`),
  );

export const returnPathFromUrl = (url: URL) =>
  safeReturnPath(url.searchParams.get(RETURN_PATH_PARAM));

export const returnPathSearch = (current: string) =>
  Option.match(safeReturnPath(current), {
    onNone: () => "",
    onSome: (path) => `?${new URLSearchParams([[RETURN_PATH_PARAM, path]])}`,
  });
