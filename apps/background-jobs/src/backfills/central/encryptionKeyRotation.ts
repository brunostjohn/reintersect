import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverSealedTables } from "./encryptionKeyRotationDiscovery";
import { processSealedTable } from "./encryptionKeyRotationProcessing";

export const EncryptionKeyRotationBackfill = defineBackfill({
  id: "encryption-key-rotation",
  title: "Encryption key rotation",
  description:
    "Re-encrypt every stored secret that opens only with a key in AGENT_ENV_VARIABLE_ENCRYPTION_KEY_PREVIOUS or APP_SECRETS_ENCRYPTION_KEY_PREVIOUS under the current key, so the previous keys can be removed.",
  completion: "Every stored secret in the table opens with the current key.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverSealedTables,
  process: processSealedTable,
});
