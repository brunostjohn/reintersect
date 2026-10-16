import { createHash } from "node:crypto";
import { Array } from "effect";

export const INTEGRATION_INSERT_TOOL_PREFIX = "integration_insert";

const INTEGRATION_ACTION_TOOL_PREFIX = "integration_action";

const DEV_INSTALL_KEY_SUFFIX = "dev";

const TOOL_KEY_MAX_LENGTH = 64;

const TOOL_KEY_HASH_LENGTH = 8;

const UNSAFE_KEY_CHARACTERS = /[^a-zA-Z0-9_-]+/g;

const integrationToolKey = (parts: ReadonlyArray<string>) => {
  const key = Array.join(
    Array.map(parts, (part) => part.replace(UNSAFE_KEY_CHARACTERS, "_")),
    "_",
  );

  if (key.length <= TOOL_KEY_MAX_LENGTH) return key;

  const digest = createHash("sha256")
    .update(Array.join(parts, "/"))
    .digest("hex")
    .slice(0, TOOL_KEY_HASH_LENGTH);

  return `${key.slice(0, TOOL_KEY_MAX_LENGTH - TOOL_KEY_HASH_LENGTH - 1)}_${digest}`;
};

const installParts = (dev: boolean) => (dev ? [DEV_INSTALL_KEY_SUFFIX] : []);

interface InsertToolKeyOptions {
  readonly slug: string;
  readonly blockType: string;
  readonly dev?: boolean;
}

export const insertToolKey = ({ slug, blockType, dev = false }: InsertToolKeyOptions) =>
  integrationToolKey([INTEGRATION_INSERT_TOOL_PREFIX, slug, blockType, ...installParts(dev)]);

interface ActionToolKeyOptions extends InsertToolKeyOptions {
  readonly action: string;
}

export const actionToolKey = ({ slug, blockType, action, dev = false }: ActionToolKeyOptions) =>
  integrationToolKey([
    INTEGRATION_ACTION_TOOL_PREFIX,
    slug,
    blockType,
    action,
    ...installParts(dev),
  ]);
