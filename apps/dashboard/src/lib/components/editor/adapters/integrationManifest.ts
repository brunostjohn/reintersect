import type { ReintersectAppManifest } from "@reintersect/api/apps";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { Option, Schema } from "effect";

export type IntegrationManifestBlock = Pick<
  ReintersectAppManifest["blocks"][number],
  "type" | "title" | "description" | "insertable" | "props"
>;

export type IntegrationManifestReference = Pick<
  ReintersectAppManifest["references"][number],
  "kind" | "title" | "patterns" | "searchable" | "hasBlock"
>;

export type IntegrationManifestMessageAction = ReintersectAppManifest["messageActions"][number];

export type IntegrationManifestCommand = NonNullable<ReintersectAppManifest["commands"]>[number];

export interface IntegrationManifest {
  readonly icon?: string;
  readonly blocks: ReadonlyArray<IntegrationManifestBlock>;
  readonly references: ReadonlyArray<IntegrationManifestReference>;
  readonly messageActions: ReadonlyArray<IntegrationManifestMessageAction>;
  readonly commands: ReadonlyArray<IntegrationManifestCommand>;
  readonly events: ReintersectAppManifest["events"];
}

export const integrationManifestOf = (manifest: unknown) =>
  Option.map(
    Schema.decodeUnknownOption(ReintersectAppManifestSchema)(manifest),
    ({ icon, blocks, references, messageActions, commands, events }): IntegrationManifest => ({
      ...(icon === undefined ? {} : { icon }),
      blocks,
      references,
      messageActions,
      commands: commands ?? [],
      events,
    }),
  );
