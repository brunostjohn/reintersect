import type {
  CallParticipantView,
  CallProfile,
  CallRoomApi,
  CallRoomEvent,
  CallViewerKind,
} from "$lib/components/calls/types";
import type { NoiseFilterLoader, RoomFactory } from "./roomFactory";

export interface CallRoomOptions {
  readonly factory: RoomFactory;
  readonly profiles: () => ReadonlyMap<string, CallProfile>;
  readonly api: CallRoomApi;
  readonly selfKind: CallViewerKind;
  readonly onEvent?: (event: CallRoomEvent) => void;
  readonly noiseFilter?: NoiseFilterLoader;
  readonly now?: () => number;
  readonly timelineOriginMs?: () => number | null;
  readonly memberWorkspace?: () => string | null;
}

export interface CallLiveStoreOptions {
  readonly api: Pick<CallRoomApi, "loadLive" | "dismissItem" | "reassignItem">;
  readonly participants: () => readonly CallParticipantView[];
}

export interface CallNamePerspective {
  readonly memberWorkspace: string | null;
  readonly homeWorkspace: string | null;
}
