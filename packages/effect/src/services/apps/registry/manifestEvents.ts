import { Array, Option, Schema } from "effect";

const ManifestEventsSchema = Schema.Struct({ events: Schema.Array(Schema.String) });

export const manifestEventsOf = (manifest: unknown) =>
  Option.match(Schema.decodeUnknownOption(ManifestEventsSchema)(manifest), {
    onNone: () => Array.empty<string>(),
    onSome: ({ events }) => events,
  });

export const manifestSubscribesTo = (manifest: unknown, type: string) =>
  Array.contains(manifestEventsOf(manifest), type);
