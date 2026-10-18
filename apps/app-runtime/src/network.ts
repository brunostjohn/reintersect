import type { ReintersectAppSocketProtocol } from "@reintersect/api/apps/runtime";
import type { EgressDenial } from "#errors";
import { reintersectAppSocketEgresses } from "@reintersect/api/apps/runtime";
import { Either, Option } from "effect";

interface IpRange {
  readonly base: bigint;
  readonly prefix: number;
  readonly bits: number;
}

interface EgressCheckOptions {
  readonly url: URL;
  readonly egressHosts: ReadonlyArray<string>;
  readonly apiHost: string;
}

interface SocketCheckOptions {
  readonly address: string;
  readonly egressHosts: ReadonlyArray<string>;
}

export interface SocketTarget {
  readonly hostname: string;
  readonly port: number;
  readonly protocol: ReintersectAppSocketProtocol;
}

const PRIVATE_SUFFIXES = [".localhost", ".local", ".internal"];

const RESERVED_DOMAINS = ["reintersect.com", "reintersect.app"];

const ipv4 = (address: string) =>
  Option.liftPredicate(
    address.split("."),
    (octets) =>
      octets.length === 4 &&
      octets.every((octet) => /^[0-9]{1,3}$/.test(octet) && Number(octet) < 256),
  ).pipe(Option.map((octets) => octets.reduce((value, octet) => value * 256n + BigInt(octet), 0n)));

const ipv6Groups = (part: string) => (part === "" ? [] : part.split(":"));

const ipv6 = (address: string) => {
  const halves = address.split("::");
  const head = ipv6Groups(halves[0] ?? "");
  const tail = ipv6Groups(halves[1] ?? "");
  const missing = 8 - head.length - tail.length;
  const groups = [...head, ...Array.from({ length: Math.max(missing, 0) }, () => "0"), ...tail];

  return Option.liftPredicate(
    groups,
    (candidate) =>
      halves.length <= 2 &&
      candidate.length === 8 &&
      (halves.length === 2 ? missing >= 1 : missing === 0) &&
      candidate.every((group) => /^[0-9a-f]{1,4}$/.test(group)),
  ).pipe(
    Option.map((valid) =>
      valid.reduce((value, group) => value * 65536n + BigInt(Number.parseInt(group, 16)), 0n),
    ),
  );
};

const range = (bits: number) => (base: string, prefix: number) => ({
  base: Option.getOrThrow(bits === 32 ? ipv4(base) : ipv6(base)),
  prefix,
  bits,
});

const v4 = range(32);
const v6 = range(128);

const PRIVATE_IPV4: ReadonlyArray<IpRange> = [
  v4("0.0.0.0", 8),
  v4("10.0.0.0", 8),
  v4("100.64.0.0", 10),
  v4("127.0.0.0", 8),
  v4("169.254.0.0", 16),
  v4("172.16.0.0", 12),
  v4("192.0.0.0", 24),
  v4("192.168.0.0", 16),
  v4("198.18.0.0", 15),
  v4("224.0.0.0", 4),
  v4("240.0.0.0", 4),
];

const PRIVATE_IPV6: ReadonlyArray<IpRange> = [
  v6("::", 96),
  v6("::ffff:0:0", 96),
  v6("64:ff9b::", 96),
  v6("64:ff9b:1::", 48),
  v6("100::", 64),
  v6("2002::", 16),
  v6("fc00::", 7),
  v6("fe80::", 10),
  v6("fec0::", 10),
  v6("ff00::", 8),
];

const inRange = (address: bigint) => (candidate: IpRange) => {
  const block = 2n ** BigInt(candidate.bits - candidate.prefix);

  return address / block === candidate.base / block;
};

const isPrivateAddress = (host: string) =>
  host.startsWith("[")
    ? Option.match(ipv6(host.slice(1, -1)), {
        onNone: () => true,
        onSome: (address) => PRIVATE_IPV6.some(inRange(address)),
      })
    : Option.exists(ipv4(host), (address) => PRIVATE_IPV4.some(inRange(address)));

export const normalizedHost = (hostname: string) => hostname.toLowerCase().replace(/\.$/, "");

const isPrivateHost = (hostname: string) => {
  const host = normalizedHost(hostname);

  return (
    host === "localhost" ||
    PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix)) ||
    isPrivateAddress(host)
  );
};

const isReservedHost = (host: string) =>
  RESERVED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));

const matchesEgressHost = (host: string) => (pattern: string) =>
  pattern.startsWith("*.") ? host.endsWith(pattern.slice(1)) : host === pattern;

export const egressDenial = ({ url, egressHosts, apiHost }: EgressCheckOptions) => {
  const host = normalizedHost(url.hostname);

  if (url.protocol !== "https:") return Option.some<EgressDenial>("Protocol");
  if (url.port !== "") return Option.some<EgressDenial>("Port");
  if (url.username !== "" || url.password !== "") return Option.some<EgressDenial>("Userinfo");
  if (isPrivateHost(host)) return Option.some<EgressDenial>("PrivateNetwork");
  if (host === normalizedHost(apiHost)) return Option.none<EgressDenial>();

  return egressHosts.some(matchesEgressHost(host)) && !isReservedHost(host)
    ? Option.none<EgressDenial>()
    : Option.some<EgressDenial>("HostNotAllowed");
};

const SOCKET_ADDRESS = /^(\[[0-9a-f:.]+\]|[^[\]:/@\s]+):([0-9]{1,5})$/i;

const SOCKET_PORT_MAX = 65_535;

export const socketEgress = ({ address, egressHosts }: SocketCheckOptions) => {
  const parsed = SOCKET_ADDRESS.exec(address);

  if (parsed === null) return Either.left<EgressDenial>("Address");

  const host = normalizedHost(parsed[1] ?? "");
  const port = Number(parsed[2]);

  if (port < 1 || port > SOCKET_PORT_MAX) return Either.left<EgressDenial>("Port");
  if (isPrivateHost(host)) return Either.left<EgressDenial>("PrivateNetwork");
  if (isReservedHost(host)) return Either.left<EgressDenial>("HostNotAllowed");

  const allowed = reintersectAppSocketEgresses(egressHosts).find(
    (socket) => socket.port === port && matchesEgressHost(host)(socket.host),
  );

  return Either.fromOption(
    Option.map(
      Option.fromNullable(allowed),
      ({ protocol }): SocketTarget => ({ hostname: host, port, protocol }),
    ),
    (): EgressDenial => "HostNotAllowed",
  );
};
