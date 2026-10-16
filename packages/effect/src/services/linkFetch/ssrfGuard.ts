import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Array, Effect, Match, Option } from "effect";
import { LinkBlockedError, LinkDnsError } from "#errors/linkFetch";
import { LINK_URL_PROTOCOLS } from "#links/schema";

const BLOCKED_HOSTNAME_SUFFIXES: ReadonlyArray<string> = [
  ".local",
  ".internal",
  ".localhost",
  ".home.arpa",
];
const LOCALHOST = "localhost";
const LINK_BLOCKED_MESSAGE = "The host is not publicly reachable";

interface Ipv4Octets {
  readonly first: number;
  readonly second: number;
  readonly third: number;
}

const PRIVATE_IPV4_RANGES: ReadonlyArray<(octets: Ipv4Octets) => boolean> = [
  ({ first }) => first === 0 || first === 10 || first === 127,
  ({ first, second }) => first === 100 && second >= 64 && second <= 127,
  ({ first, second }) => first === 169 && second === 254,
  ({ first, second }) => first === 172 && second >= 16 && second <= 31,
  ({ first, second, third }) => first === 192 && second === 0 && third === 0,
  ({ first, second }) => first === 192 && second === 168,
  ({ first, second }) => first === 198 && (second === 18 || second === 19),
  ({ first }) => first >= 224,
];

const isPublicIpv4 = (address: string) => {
  const [first, second, third] = Array.map(address.split("."), Number);

  return !Array.some(PRIVATE_IPV4_RANGES, (isPrivate) => isPrivate({ first, second, third }));
};

const IPV6_GROUPS = 8;
const OCTET_RANGE = 256;
const IPV4_MAPPED_GROUPS = [0, 0, 0, 0, 0, 0xff_ff];
const IPV4_COMPATIBLE_GROUPS = [0, 0, 0, 0, 0, 0];
const NAT64_GROUPS = [0x64, 0xff_9b, 0, 0, 0, 0];
const SIX_TO_FOUR_GROUP = 0x20_02;
const RESERVED_IPV6_PREFIXES: ReadonlyArray<ReadonlyArray<number>> = [
  [0x20_01, 0x0d_b8],
  [0x20_01, 0],
  [0x64, 0xff_9b, 1],
  [0x01_00, 0, 0, 0],
  [0, 0, 0, 0, 0xff_ff, 0],
];

const ipv6GroupsOf = (address: string) => {
  const withoutQuad = address.replace(/(\d+\.\d+\.\d+\.\d+)$/u, (quad) => {
    const [a = 0, b = 0, c = 0, d = 0] = Array.map(quad.split("."), Number);

    return `${(a * OCTET_RANGE + b).toString(16)}:${(c * OCTET_RANGE + d).toString(16)}`;
  });
  const [head = "", tail = ""] = withoutQuad.split("::");
  const parse = (part: string) =>
    part === "" ? [] : Array.map(part.split(":"), (group) => Number.parseInt(group, 16));
  const left = parse(head);
  const right = withoutQuad.includes("::") ? parse(tail) : [];
  const fill = IPV6_GROUPS - left.length - right.length;
  const zeros = fill > 0 ? Array.makeBy(fill, () => 0) : [];
  const groups = [...left, ...zeros, ...right];

  return groups.length === IPV6_GROUPS ? Option.some(groups) : Option.none<Array<number>>();
};

const dottedQuadOf = (high: number, low: number) =>
  [
    Math.floor(high / OCTET_RANGE),
    high % OCTET_RANGE,
    Math.floor(low / OCTET_RANGE),
    low % OCTET_RANGE,
  ].join(".");

const startsWithGroups = (groups: ReadonlyArray<number>, prefix: ReadonlyArray<number>) =>
  Array.every(prefix, (value, index) => groups[index] === value);

const embeddedIpv4Of = (groups: ReadonlyArray<number>) => {
  const tail = dottedQuadOf(groups[6] ?? 0, groups[7] ?? 0);

  if (startsWithGroups(groups, IPV4_MAPPED_GROUPS)) return Option.some(tail);
  if (startsWithGroups(groups, IPV4_COMPATIBLE_GROUPS)) return Option.some(tail);
  if (startsWithGroups(groups, NAT64_GROUPS)) return Option.some(tail);
  if (groups[0] === SIX_TO_FOUR_GROUP) {
    return Option.some(dottedQuadOf(groups[1] ?? 0, groups[2] ?? 0));
  }

  return Option.none<string>();
};

const isReservedIpv6 = (groups: ReadonlyArray<number>) => {
  const first = groups[0] ?? 0;

  return (
    Array.some(RESERVED_IPV6_PREFIXES, (prefix) => startsWithGroups(groups, prefix)) ||
    (first >= 0xfc_00 && first <= 0xfd_ff) ||
    (first >= 0xfe_80 && first <= 0xfe_ff) ||
    first >= 0xff_00
  );
};

const isPublicIpv6 = (address: string) =>
  Option.match(ipv6GroupsOf(address), {
    onNone: () => false,
    onSome: (groups) =>
      !isReservedIpv6(groups) &&
      Option.match(embeddedIpv4Of(groups), { onNone: () => true, onSome: isPublicIpv4 }),
  });

export const isPublicAddress = (address: string) =>
  Match.value(isIP(address)).pipe(
    Match.when(4, () => isPublicIpv4(address)),
    Match.when(6, () => isPublicIpv6(address.toLowerCase())),
    Match.orElse(() => false),
  );

export const isBlockedHostname = (hostname: string) => {
  const normalized = hostname.toLowerCase().replace(/\.$/, "");

  return (
    normalized === LOCALHOST ||
    Array.some(BLOCKED_HOSTNAME_SUFFIXES, (suffix) => normalized.endsWith(suffix))
  );
};

export const linkHost = (url: URL) => url.hostname.toLowerCase().replace(/^\[|\]$/g, "");

export class LinkDnsResolver extends Effect.Service<LinkDnsResolver>()(
  "@reintersect/effect/services/LinkDnsResolver",
  {
    succeed: {
      lookup: (hostname: string) =>
        Effect.tryPromise({
          try: () => lookup(hostname, { all: true }),
          catch: () => new LinkDnsError({ host: hostname, message: "Failed to resolve the host" }),
        }).pipe(Effect.map(Array.map((entry) => entry.address))),
    },
  },
) {}

export const assertPublicUrl = Effect.fn("linkFetch.assertPublicUrl")(function* (url: URL) {
  const resolver = yield* LinkDnsResolver;

  const host = linkHost(url);
  const blocked = new LinkBlockedError({ host, message: LINK_BLOCKED_MESSAGE });

  if (!LINK_URL_PROTOCOLS.includes(url.protocol) || isBlockedHostname(host)) return yield* blocked;

  const addresses: ReadonlyArray<string> = isIP(host) === 0 ? yield* resolver.lookup(host) : [host];

  if (!(Array.isNonEmptyReadonlyArray(addresses) && Array.every(addresses, isPublicAddress))) {
    return yield* blocked;
  }

  return addresses;
});
