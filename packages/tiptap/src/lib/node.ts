import { Node, type NodeConfig } from "@tiptap/core";

interface ForcedTiptapOptions<Options = any, Storage = any> {
  name: NodeConfig<Options, Storage>["name"];
  renderText: NodeConfig<Options, Storage>["renderText"];
  renderHTML: NodeConfig<Options, Storage>["renderHTML"];
  renderMarkdown: NodeConfig<Options, Storage>["renderMarkdown"];
  parseHTML: NodeConfig<Options, Storage>["parseHTML"];
}

export type BaseNodeCreateFn<Options = any, Storage = any> = (
  internalOptions?: Partial<NodeConfig<Options, Storage>>,
) => Node<Options, Storage>;
export type BaseNodeCreate<Options = any, Storage = any> = () => {
  baseNodeCreate: BaseNodeCreateFn<Options, Storage>;
  options: Partial<NodeConfig<Options, Storage>> & ForcedTiptapOptions<Options, Storage>;
};

export const createNodeBase = <Options = any, Storage = any>(
  options: Partial<NodeConfig<Options, Storage>> & ForcedTiptapOptions<Options, Storage>,
): BaseNodeCreate<Options, Storage> => {
  const baseNodeCreate = <T = Options, S = Storage>(internalOptions?: Partial<NodeConfig<T, S>>) =>
    Node.create<T, S>({ ...(options as Partial<NodeConfig<T, S>>), ...(internalOptions ?? {}) });

  return () => ({ baseNodeCreate: baseNodeCreate<Options, Storage>, options });
};
