import type { ErrorEvent } from "@sentry/node";
import { Array, Option, Predicate, pipe } from "effect";

const HOOK_TOKEN_PATTERN = /(\/hooks\/[^/?#]+\/)[^/?#]+/g;

export const redactHookToken = (url: string) => url.replace(HOOK_TOKEN_PATTERN, "$1[redacted]");

interface MaybeHookTransaction {
  readonly transaction?: string;
  readonly request?: { readonly url?: string };
}

export const isHookTransaction = ({ transaction, request }: MaybeHookTransaction) =>
  pipe(
    [transaction, request?.url],
    Array.filterMap(Option.fromNullable),
    Array.some((value) => value.includes("/hooks/")),
  );

export const scrubHookTokens = (event: ErrorEvent) => ({
  ...event,
  request: event.request && {
    ...event.request,
    url: event.request.url && redactHookToken(event.request.url),
  },
  breadcrumbs: event.breadcrumbs?.map((breadcrumb) =>
    pipe(
      Option.fromNullable(breadcrumb.data?.url),
      Option.filter(Predicate.isString),
      Option.match({
        onNone: () => breadcrumb,
        onSome: (url) => ({
          ...breadcrumb,
          data: { ...breadcrumb.data, url: redactHookToken(url) },
        }),
      }),
    ),
  ),
});
