import type { ViewerAnchor } from "./types";
import { Option, Predicate, pipe, Schema } from "effect";

interface NavigationEntryLike {
  readonly getState: () => unknown;
}

interface NavigationLike {
  readonly currentEntry: NavigationEntryLike | null;
  readonly updateCurrentEntry: (options: { state: unknown }) => void;
}

const ViewerAnchorSchema = Schema.Struct({ id: Schema.String, offset: Schema.Number });

const decodeAnchor = Schema.decodeUnknownOption(ViewerAnchorSchema);

const stateKey = (connectionId: string) => `connect-viewer:${connectionId}`;

const currentEntry = () =>
  pipe(
    Option.fromNullable((globalThis as { navigation?: NavigationLike }).navigation),
    Option.flatMap((navigation) =>
      Option.map(Option.fromNullable(navigation.currentEntry), (entry) => ({ navigation, entry })),
    ),
  );

const entryState = (entry: NavigationEntryLike) =>
  pipe(
    Option.liftPredicate(entry.getState(), Predicate.isRecord),
    Option.getOrElse((): Readonly<Record<string, unknown>> => ({})),
  );

export const readViewerAnchor = (connectionId: string) =>
  pipe(
    currentEntry(),
    Option.flatMap(({ entry }) => decodeAnchor(entryState(entry)[stateKey(connectionId)])),
    Option.getOrNull,
  );

export const writeViewerAnchor = (connectionId: string, anchor: ViewerAnchor) =>
  Option.map(currentEntry(), ({ navigation, entry }) =>
    navigation.updateCurrentEntry({
      state: { ...entryState(entry), [stateKey(connectionId)]: anchor },
    }),
  );
