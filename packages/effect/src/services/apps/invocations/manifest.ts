import type { AppMessageActionDeclaration } from "./types";
import {
  ReintersectAppManifestCommandSchema,
  ReintersectAppMessageActionContextSchema,
} from "@reintersect/api/apps";
import { Array, Option, pipe, Schema } from "effect";

const InvocationManifestSchema = Schema.Struct({
  commands: Schema.optional(Schema.Array(ReintersectAppManifestCommandSchema)),
  messageActions: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      label: Schema.String,
      context: Schema.optional(ReintersectAppMessageActionContextSchema),
    }),
  ),
});

const invocationManifest = Schema.decodeUnknownOption(InvocationManifestSchema);

export const declaredAppCommand = (manifest: unknown, name: string) =>
  pipe(
    invocationManifest(manifest),
    Option.flatMap(({ commands = [] }) =>
      Array.findFirst(commands, (command) => command.name === name),
    ),
  );

export const declaredAppMessageAction = (manifest: unknown, id: string) =>
  pipe(
    invocationManifest(manifest),
    Option.flatMap(({ messageActions }) =>
      Array.findFirst(messageActions, (action) => action.id === id),
    ),
    Option.map(
      ({ label, context = "message" }): AppMessageActionDeclaration => ({ id, label, context }),
    ),
  );
