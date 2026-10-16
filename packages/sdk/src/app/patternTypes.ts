import type { REINTERSECT_APP_FALLBACK_PUBLIC_SUFFIXES } from "@reintersect/api/apps";

type PublicSuffix = (typeof REINTERSECT_APP_FALLBACK_PUBLIC_SUFFIXES)[number];

type OptionalSubdomains = "{*.}?";

type OptionalSlash = "{/}?";

type IdentChar =
  | "_"
  | "a"
  | "b"
  | "c"
  | "d"
  | "e"
  | "f"
  | "g"
  | "h"
  | "i"
  | "j"
  | "k"
  | "l"
  | "m"
  | "n"
  | "o"
  | "p"
  | "q"
  | "r"
  | "s"
  | "t"
  | "u"
  | "v"
  | "w"
  | "x"
  | "y"
  | "z"
  | "A"
  | "B"
  | "C"
  | "D"
  | "E"
  | "F"
  | "G"
  | "H"
  | "I"
  | "J"
  | "K"
  | "L"
  | "M"
  | "N"
  | "O"
  | "P"
  | "Q"
  | "R"
  | "S"
  | "T"
  | "U"
  | "V"
  | "W"
  | "X"
  | "Y"
  | "Z"
  | "0"
  | "1"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9";

export type IsIdentifier<S extends string> = S extends ""
  ? false
  : S extends `${infer C}${infer Rest}`
    ? C extends IdentChar
      ? Rest extends ""
        ? true
        : IsIdentifier<Rest>
      : false
    : false;

type First<A, B> = [A] extends [never] ? B : A;

type WildcardError<
  Prefix extends string,
  Suffix extends string,
> = Suffix extends `${string}*${string}`
  ? `Host "${Prefix}${Suffix}" may contain only one leading "*." wildcard`
  : Suffix extends PublicSuffix
    ? `Wildcard "${Prefix}${Suffix}" spans a public suffix: use a registrable domain such as "${Prefix}example.${Suffix}"`
    : Suffix extends `${string}.${string}`
      ? never
      : `Wildcard "${Prefix}${Suffix}" spans a public suffix: use a registrable domain such as "${Prefix}example.${Suffix}"`;

type HostError<H extends string> = H extends `${OptionalSubdomains}${infer Suffix}`
  ? WildcardError<OptionalSubdomains, Suffix>
  : H extends `${string}${"?" | "#"}${string}`
    ? "Search (?) and hash (#) patterns are not supported: references match scheme, host and path only"
    : H extends `${string}:${string}`
      ? `Host "${H}" has a port or :param; hosts must be literal or a leading "*." wildcard`
      : H extends `*.${infer Suffix}`
        ? WildcardError<"*.", Suffix>
        : H extends `${string}*${string}`
          ? `Host "${H}" may only use a leading "*." wildcard label`
          : never;

type SegmentError<S extends string, Last extends boolean> = S extends `${string}#${string}`
  ? "Hash patterns (#...) are not supported: references match scheme, host and path only"
  : S extends `:${infer Name}`
    ? Name extends `${string}(${string}`
      ? `Custom regex groups are not supported in ":${Name}": use a plain :param and validate it in resolve`
      : Name extends `${string}:${string}`
        ? `Segment "${S}" has more than one :param: each path segment may hold at most one`
        : Name extends `${infer Optional}?`
          ? Last extends true
            ? IsIdentifier<Optional> extends true
              ? never
              : `Parameter name "${Optional}" must use only letters, digits and _`
            : `Only the final path segment may be optional (":${Optional}?")`
          : Name extends `${string}?${string}`
            ? "Search patterns (?...) are not supported: references match scheme, host and path only"
            : Name extends `${string}*${string}`
              ? `Segment "${S}" mixes a :param with "*"`
              : IsIdentifier<Name> extends true
                ? never
                : `Parameter name "${Name}" must use only letters, digits and _`
    : S extends `${string}(${string}`
      ? `Custom regex groups are not supported in "${S}"`
      : S extends `${string}?${string}`
        ? "Search patterns (?...) are not supported: references match scheme, host and path only"
        : S extends "*"
          ? Last extends true
            ? never
            : `"*" is only allowed as the final path segment`
          : S extends `${string}*${string}`
            ? `"*" must be a whole path segment (found "${S}")`
            : S extends `${string}:${string}`
              ? `Parameters must occupy a whole path segment (found "${S}")`
              : never;

type PathError<P extends string> = P extends `${infer Segment}/${infer Rest}`
  ? [SegmentError<Segment, false>] extends [never]
    ? PathError<Rest>
    : SegmentError<Segment, false>
  : SegmentError<P, true>;

type StripOptionalSlash<P extends string> = P extends `${infer Path}${OptionalSlash}` ? Path : P;

export type PatternError<P extends string> = string extends P
  ? "Reference patterns must be string literals so Reintersect can match them statically"
  : P extends `${infer Scheme}://${infer Rest}`
    ? Scheme extends "https"
      ? Rest extends `${infer Host}/${infer Path}`
        ? First<HostError<Host>, PathError<StripOptionalSlash<Path>>>
        : HostError<Rest>
      : `Reference patterns must use https:// (found "${Scheme}://")`
    : "Reference patterns must be absolute https:// URLs";

export type ValidPattern<P extends string> = [PatternError<P>] extends [never]
  ? P
  : PatternError<P>;

type SegmentParams<S extends string> = S extends `:${infer Name}?`
  ? { [K in Name]?: string }
  : S extends `:${infer Name}`
    ? { [K in Name]: string }
    : S extends "*"
      ? { rest: string }
      : unknown;

type PathParams<P extends string, Acc = unknown> = P extends `${infer Segment}/${infer Rest}`
  ? PathParams<Rest, Acc & SegmentParams<Segment>>
  : Acc & SegmentParams<P>;

type Simplify<T> = { [K in keyof T]: T[K] };

export type ParamsOf<P extends string> = P extends `https://${string}/${infer Path}`
  ? Simplify<PathParams<StripOptionalSlash<Path>>>
  : Record<never, never>;

export type ValidPatterns<P> = {
  readonly [K in keyof P]: P[K] extends string ? ValidPattern<P[K]> : never;
};

export type PatternMatch<P> = {
  readonly [K in keyof P & string]: {
    readonly patternId: K;
    readonly params: P[K] extends string ? ParamsOf<P[K]> : never;
  };
}[keyof P & string];
