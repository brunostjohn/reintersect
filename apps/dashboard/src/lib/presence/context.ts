import type { DisplayedStatus, MemberPresence } from "@reintersect/effect/schema";
import type { ActivePresenceOverride } from "./types";
import { createContext, getContext, hasContext, onMount, setContext } from "svelte";
import { useRealtimeActivity } from "$lib/realtimeActivity/context";
import { PresenceDirectory } from "./directory.svelte";

export interface PresenceReader {
  isOnline(memberId: string): boolean;
  presenceOf(memberId: string): MemberPresence;
  statusOf(memberId: string): DisplayedStatus | null;
  overrideOf(memberId: string): ActivePresenceOverride | null;
  silencesAlert(callRing: boolean): boolean;
  readonly myPresence: MemberPresence;
  readonly myOverride: ActivePresenceOverride | null;
  readonly myDndCallsRing: boolean;
}

export type PresenceReaderInput = Pick<PresenceReader, "isOnline"> & Partial<PresenceReader>;

const PRESENCE_CONTEXT_KEY = Symbol("presence");

const completeReader = (reader: PresenceReaderInput): PresenceReader => ({
  isOnline: (memberId) => reader.isOnline(memberId),
  presenceOf: (memberId) =>
    reader.presenceOf?.(memberId) ?? (reader.isOnline(memberId) ? "online" : "offline"),
  statusOf: (memberId) => reader.statusOf?.(memberId) ?? null,
  overrideOf: (memberId) => reader.overrideOf?.(memberId) ?? null,
  silencesAlert: (callRing) => reader.silencesAlert?.(callRing) ?? false,
  get myPresence() {
    return reader.myPresence ?? "offline";
  },
  get myOverride() {
    return reader.myOverride ?? null;
  },
  get myDndCallsRing() {
    return reader.myDndCallsRing ?? true;
  },
});

export const setPresenceContext = (reader: PresenceReaderInput) =>
  setContext(PRESENCE_CONTEXT_KEY, completeReader(reader));

export const usePresence = () =>
  hasContext(PRESENCE_CONTEXT_KEY) ? getContext<PresenceReader>(PRESENCE_CONTEXT_KEY) : undefined;

const [usePresenceDirectory, setPresenceDirectoryContext] = createContext<PresenceDirectory>();

export const providePresence = () => {
  const { presence } = useRealtimeActivity();

  const directory = new PresenceDirectory(presence);

  onMount(() => presence.track());
  setPresenceDirectoryContext(directory);
  return setPresenceContext(directory);
};

export { usePresenceDirectory };
