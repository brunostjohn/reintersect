import type { Socket } from "@effect/platform";
import { AppDevRelayCloseKeySchema } from "@reintersect/api/apps";
import { Schema } from "effect";

export class AppDevRelayClosed extends Schema.TaggedError<AppDevRelayClosed>()(
  "AppDevRelayClosed",
  { key: AppDevRelayCloseKeySchema },
) {}

export interface AppDevRelayDeveloper {
  readonly memberId: string;
  readonly workspaceId: string;
}

export interface AppDevRelaySessionOptions {
  readonly socket: Socket.Socket;
  readonly developer: AppDevRelayDeveloper;
}

export interface LoadAppDevRelayInstallOptions {
  readonly developer: AppDevRelayDeveloper;
  readonly devInstallId: string;
}
