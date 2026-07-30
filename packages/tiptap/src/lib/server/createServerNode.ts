import type { NodeConfig } from "@tiptap/core";
import type { BaseNodeCreate } from "#lib/node.ts";

export const createServerNode = <Options = any, Storage = any>(
  base: BaseNodeCreate<Options, Storage>,
) => {
  const { baseNodeCreate, options } = base();

  return (extraServerOptions?: Partial<NodeConfig<Options, Storage>>) =>
    baseNodeCreate(extraServerOptions);
};
