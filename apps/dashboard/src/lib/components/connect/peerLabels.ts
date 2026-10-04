import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { ConnectPeerKind } from "./types";
import { m } from "@reintersect/copy/messages";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, Match } from "effect";

export const connectKindLabel = (kind: ConnectPeerKind) =>
  kind === "slack" ? m.connect_settings_kind_slack() : m.connect_settings_kind_reintersect();

export const connectStatusLabel = (status: ConnectPeerStatus) =>
  Match.value(status).pipe(
    Match.when("invited", () => m.connect_settings_status_invited()),
    Match.when("active", () => m.connect_settings_status_active()),
    Match.when("paused", () => m.connect_settings_status_paused()),
    Match.when("disconnected", () => m.connect_settings_status_disconnected()),
    Match.when("revoked", () => m.connect_settings_status_revoked()),
    Match.when("gone", () => m.connect_settings_status_gone()),
    Match.exhaustive,
  );

export const isLiveStatus = (status: ConnectPeerStatus) =>
  Array.contains(CONNECT_RECEIVING_PEER_STATUSES, status);
