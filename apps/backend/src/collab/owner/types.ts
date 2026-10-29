import type { ConversationChangeSource } from "@reintersect/database/generatedClient";
import type { StoryGate } from "@reintersect/effect/schema";
import type {
  StoryBlockOriginSummary,
  StoryBlockRegion,
  StoryEditAttribution,
  StoryReadRequest,
  StoryReadResult,
  StoryWriteRequest,
  StoryWriteResult,
} from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Node, Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type {
  Deferred,
  Effect,
  FiberSet,
  HashMap,
  HashSet,
  MutableRef,
  Option,
  Queue,
  Ref,
} from "effect";
import type * as Y from "yjs";
import type { StoryReaderSignature } from "#collab/auth/access";
import type { OwnerStory } from "#collab/owner/state";
import type { StoryEditorsMessage } from "#collab/ownership/events";
import type { LeaseClock } from "#collab/ownership/lease";
import type { PreparedWrite } from "#collab/ownership/ownerRpc";
import type {
  FlushBlockOrigin,
  FlushMemberEdit,
  StoryAppliedWrite,
  StoryCitationRef,
  StoryLeakRefusedError,
  StoryNotOwnerError,
  StoryOwnerUnavailableError,
  StoryViewStaleError,
} from "#collab/types";

export type StoryWriteDeferred = Deferred.Deferred<StoryWriteResult, StoryNotOwnerError>;

export interface WriteTicket {
  readonly applied: StoryWriteDeferred;
  readonly persisted: StoryWriteDeferred;
}

export interface WriteIndex {
  readonly tickets: HashMap.HashMap<string, WriteTicket>;
  readonly order: ReadonlyArray<string>;
}

export interface SettledWrite {
  readonly ticket: WriteTicket;
  readonly results: StoryWriteResult["results"];
}

export interface FlushBuffer {
  readonly coreUpdates: ReadonlyArray<Uint8Array>;
  readonly memberIds: ReadonlyArray<string>;
  readonly appliedWrites: ReadonlyArray<StoryAppliedWrite>;
  readonly blockOrigins: ReadonlyArray<FlushBlockOrigin>;
  readonly lastMemberEdit: Option.Option<FlushMemberEdit>;
  readonly settled: ReadonlyArray<SettledWrite>;
  readonly titleSource: ConversationChangeSource;
}

export interface StoryTitleMirror {
  readonly emoji: string | null;
  readonly title: string;
}

export interface StoryCitationIndex {
  readonly core: Option.Option<Node>;
  readonly blocks: HashMap.HashMap<string, ReadonlyArray<StoryCitationRef>>;
}

export interface FlushedMarks {
  readonly views: HashMap.HashMap<string, Uint8Array>;
  readonly gates: HashSet.HashSet<StoryGate>;
  readonly title: StoryTitleMirror;
  readonly wal: WalCoveredThrough;
  readonly citations: StoryCitationIndex;
}

export type WalCoveredThrough = HashMap.HashMap<string, string>;

export interface WalCoverage {
  readonly room: string;
  readonly snapshot: Y.Snapshot;
}

export interface PersistedViewRow {
  readonly stateBase64: string;
  readonly base: unknown;
  readonly lensVersion: number;
}

export interface ViewRow {
  readonly sigHash: string;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly epoch: number;
  readonly persisted: Option.Option<PersistedViewRow>;
}

export type YjsUpdateListener = (update: Uint8Array, origin: unknown) => void;

export interface RoomHandle {
  readonly room: string;
  readonly sigHash: string;
  readonly doc: Y.Doc;
  readonly marker: YjsUpdateListener;
  readonly release: Option.Option<Effect.Effect<void>>;
  readonly absentSince: Option.Option<number>;
}

export interface EditorActivity {
  readonly lastSeen: number;
  readonly blocks: HashMap.HashMap<string, number>;
}

export type EditorWindow = HashMap.HashMap<string, HashMap.HashMap<string, EditorActivity>>;

export interface SessionEditors {
  readonly memberIds: ReadonlyArray<string>;
  readonly attribution: StoryEditAttribution;
}

export interface EditSession {
  readonly blockId: string;
  readonly rooms: ReadonlyArray<string>;
  readonly sigHash: string;
  readonly gate: StoryGate | null;
  readonly startedAt: number;
  readonly lastChangeAt: number;
  readonly before: StoryNodeJson | null;
  readonly after: StoryNodeJson | null;
  readonly createdFromScratch: boolean;
  readonly editors: Option.Option<SessionEditors>;
}

export interface ClosedEditSession extends EditSession {
  readonly region: StoryBlockRegion | null;
}

export type EditSessions = HashMap.HashMap<string, EditSession>;

export interface OwnedLedger {
  readonly story: OwnerStory;
  readonly lease: LeaseClock;
  readonly writes: WriteIndex;
  readonly buffer: FlushBuffer;
  readonly flushed: FlushedMarks;
  readonly origins: HashMap.HashMap<string, StoryBlockOriginSummary>;
  readonly rows: HashMap.HashMap<string, ViewRow>;
  readonly rooms: HashMap.HashMap<string, RoomHandle>;
  readonly idleSince: Option.Option<number>;
  readonly editors: EditorWindow;
  readonly sessions: EditSessions;
  readonly closedSessions: ReadonlyArray<EditSession>;
}

export type OwnedStoryExit = "lost" | "idle";

export type IngressDirtyViews = MutableRef.MutableRef<HashSet.HashSet<string>>;

export interface OwnedStoryContext {
  readonly storyId: string;
  readonly token: number;
  readonly replicaKey: string;
  readonly schema: ProseMirrorSchema;
  readonly ledger: Ref.Ref<OwnedLedger>;
  readonly ingressDirty: IngressDirtyViews;
  readonly wake: Queue.Queue<void>;
  readonly exit: Deferred.Deferred<OwnedStoryExit>;
  readonly flushLock: Effect.Semaphore;
  readonly viewLock: Effect.Semaphore;
  readonly loops: FiberSet.FiberSet;
  readonly background: FiberSet.FiberSet;
}

export interface StoryViewRoom {
  readonly room: string;
  readonly epoch: number;
}

export interface StoryViewState {
  readonly state: Uint8Array;
}

export interface StoryAttribution {
  readonly blockOrigins: ReadonlyArray<FlushBlockOrigin>;
  readonly memberIds: ReadonlyArray<string>;
  readonly lastMemberEdit: Option.Option<FlushMemberEdit>;
}

export interface EnsureViewOptions {
  readonly signature: StoryReaderSignature;
}

export interface RoomOptions {
  readonly room: string;
}

export interface AttachRoomOptions extends RoomOptions {
  readonly doc: Y.Doc;
}

export type OwnedStoryFailure = StoryNotOwnerError | StoryOwnerUnavailableError;

export type RoomFailure = StoryViewStaleError | StoryLeakRefusedError | OwnedStoryFailure;

export interface OwnedStory {
  readonly storyId: string;
  readonly token: number;
  readonly exit: Effect.Effect<OwnedStoryExit>;
  readonly ensureView: (
    options: EnsureViewOptions,
  ) => Effect.Effect<StoryViewRoom, OwnedStoryFailure | StoryLeakRefusedError>;
  readonly loadView: (options: RoomOptions) => Effect.Effect<StoryViewState, RoomFailure>;
  readonly attachRoom: (options: AttachRoomOptions) => Effect.Effect<void, RoomFailure>;
  readonly submitWrite: (
    request: StoryWriteRequest,
    prepared?: PreparedWrite,
  ) => Effect.Effect<StoryWriteResult, StoryNotOwnerError>;
  readonly read: (
    request: StoryReadRequest,
  ) => Effect.Effect<StoryReadResult, StoryLeakRefusedError>;
  readonly attribute: (attribution: StoryAttribution) => Effect.Effect<void>;
  readonly recordEditors: (message: StoryEditorsMessage) => Effect.Effect<void>;
  readonly seal: Effect.Effect<void, OwnedStoryFailure>;
}
