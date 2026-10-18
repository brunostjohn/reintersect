import { Array, Option, Schema } from "effect";
import { REINTERSECT_APP_DOMAIN_PATTERN } from "./primitives";

export const REINTERSECT_APP_SOCKET_PROTOCOLS = ["tcp", "tls", "postgres"] as const;

export type ReintersectAppSocketProtocol = (typeof REINTERSECT_APP_SOCKET_PROTOCOLS)[number];

export const REINTERSECT_APP_EGRESS_ENTRY_MAX_LENGTH = 270;

const SOCKET_PORT_MAX = 65_535;

const SOCKET_EGRESS = /^([a-z]+):\/\/([^/:]+):([0-9]{1,5})$/;

export interface ReintersectAppSocketEgress {
  readonly protocol: ReintersectAppSocketProtocol;
  readonly host: string;
  readonly port: number;
}

export const isReintersectAppEgressHost = (host: string) =>
  host.length <= 255 &&
  REINTERSECT_APP_DOMAIN_PATTERN.test(host.startsWith("*.") ? host.slice(2) : host);

const isSocketProtocol = (value: string): value is ReintersectAppSocketProtocol =>
  Array.contains(REINTERSECT_APP_SOCKET_PROTOCOLS, value);

export const reintersectAppSocketEgress = (entry: string) =>
  Option.fromNullable(SOCKET_EGRESS.exec(entry)).pipe(
    Option.flatMap(([, protocol = "", host = "", port = ""]) =>
      Option.liftPredicate(
        { protocol, host, port: Number(port) },
        (socket): socket is ReintersectAppSocketEgress =>
          isSocketProtocol(socket.protocol) &&
          isReintersectAppEgressHost(socket.host) &&
          socket.port >= 1 &&
          socket.port <= SOCKET_PORT_MAX,
      ),
    ),
  );

export const isReintersectAppEgressEntry = (entry: string) =>
  entry.length <= REINTERSECT_APP_EGRESS_ENTRY_MAX_LENGTH &&
  (isReintersectAppEgressHost(entry) || Option.isSome(reintersectAppSocketEgress(entry)));

export const reintersectAppEgressHostOf = (entry: string) =>
  Option.match(reintersectAppSocketEgress(entry), {
    onNone: () => entry,
    onSome: ({ host }) => host,
  });

export const reintersectAppSocketEgresses = (entries: ReadonlyArray<string>) =>
  Array.getSomes(Array.map(entries, reintersectAppSocketEgress));

export const ReintersectAppEgressHostSchema = Schema.String.pipe(
  Schema.filter(isReintersectAppEgressEntry, {
    message: () =>
      'Expected a lowercase domain name, optionally prefixed with "*.", or a socket destination such as "postgres://db.example.com:5432" (tcp://, tls:// or postgres://, then a host and a port)',
  }),
);
