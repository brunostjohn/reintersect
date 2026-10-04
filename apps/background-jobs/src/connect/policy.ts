import type {
  ActorKind,
  ConnectObjectKind,
  ConnectOp,
} from "@reintersect/database/generatedClient";
import { Data, Match, Option } from "effect";

export type DeliveryDecision = Data.TaggedEnum<{
  apply: Record<never, never>;
  skip: { readonly reason: string };
}>;

export const DeliveryDecision = Data.taggedEnum<DeliveryDecision>();

export interface PolicySource {
  readonly internal: boolean;
  readonly rootAppStreamId: string | null;
  readonly authorKind: ActorKind;
  readonly rootAuthorKind: ActorKind;
  readonly registeredOriginPeerId: Option.Option<string>;
}

interface DeliveryRoute {
  readonly op: ConnectOp;
  readonly sourcePeerId: string;
  readonly targetPeerId?: string;
}

export interface DeliveryPolicyOptions extends DeliveryRoute {
  readonly objectKind: ConnectObjectKind;
  readonly source: Option.Option<PolicySource>;
}

const LOCAL_AUTHOR_KINDS: ReadonlySet<ActorKind> = new Set(["app", "imported", "agent"]);

const isBackfillRelay = ({ op, targetPeerId }: DeliveryRoute, originPeerId: string) =>
  op === "backfill" && targetPeerId !== undefined && originPeerId !== targetPeerId;

const isMirrorEcho = (route: DeliveryRoute, originPeerId: string) =>
  originPeerId !== route.sourcePeerId && !isBackfillRelay(route, originPeerId);

const sourceDecision = (source: PolicySource, route: DeliveryRoute) =>
  Match.value(source).pipe(
    Match.when({ internal: true }, () => DeliveryDecision.skip({ reason: "internal" })),
    Match.when(
      ({ rootAppStreamId }) => rootAppStreamId !== null,
      () => DeliveryDecision.skip({ reason: "app_stream" }),
    ),
    Match.when(
      ({ authorKind, rootAuthorKind }) =>
        LOCAL_AUTHOR_KINDS.has(authorKind) || LOCAL_AUTHOR_KINDS.has(rootAuthorKind),
      () => DeliveryDecision.skip({ reason: "local_author" }),
    ),
    Match.when(
      ({ registeredOriginPeerId }) =>
        Option.exists(registeredOriginPeerId, (originPeerId) => isMirrorEcho(route, originPeerId)),
      () => DeliveryDecision.skip({ reason: "mirror_echo" }),
    ),
    Match.orElse(() => DeliveryDecision.apply()),
  );

export const deliveryPolicy = ({ objectKind, source, ...route }: DeliveryPolicyOptions) =>
  Match.value({ op: route.op, objectKind }).pipe(
    Match.when({ objectKind: Match.is("decision", "call", "callSummary") }, () =>
      DeliveryDecision.skip({ reason: "unsupported_kind" }),
    ),
    Match.when({ op: "delete" }, () => DeliveryDecision.apply()),
    Match.orElse(() =>
      Option.match(source, {
        onNone: () => DeliveryDecision.skip({ reason: "source_missing" }),
        onSome: (row) => sourceDecision(row, route),
      }),
    ),
  );
