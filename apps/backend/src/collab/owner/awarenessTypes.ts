import type { Projection } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { HashMap, Option } from "effect";
import type * as Y from "yjs";
import { Data } from "effect";

export type PositionMapping = Map<Y.XmlElement, Node>;

export interface RoomPositions {
  readonly doc: Y.Doc;
  readonly fragment: Y.XmlFragment;
  readonly mapping: PositionMapping;
}

export interface Caret {
  readonly anchor: number;
  readonly head: number;
}

export interface MirrorRoom {
  readonly room: string;
  readonly projection: Projection;
  readonly positions: Option.Option<RoomPositions>;
  readonly ownClientId: number;
  readonly states: ReadonlyMap<number, unknown>;
}

export type DesiredState = Data.TaggedEnum<{
  Write: { readonly json: string };
  Keep: Record<never, never>;
}>;

export const DesiredState = Data.taggedEnum<DesiredState>();

export interface RoomPlan {
  readonly room: string;
  readonly desired: HashMap.HashMap<number, DesiredState>;
  readonly overflow: number;
}

export interface AwarenessEntry {
  readonly clientId: number;
  readonly clock: number;
  readonly json: string;
}

export interface MirrorSlot {
  readonly clock: number;
  readonly json: string;
  readonly sentAt: number;
}

export type MirrorSlots = HashMap.HashMap<number, MirrorSlot>;
