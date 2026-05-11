import type { MarkConfig } from "@tiptap/core";
import { Mark } from "@tiptap/core";

interface ForcedTiptapOptions<Options = any, Storage = any> {
  name: MarkConfig<Options, Storage>["name"];
  renderHTML: MarkConfig<Options, Storage>["renderHTML"];
  renderMarkdown: MarkConfig<Options, Storage>["renderMarkdown"];
  parseHTML: MarkConfig<Options, Storage>["parseHTML"];
}

export type BaseMarkCreateFn<Options = any, Storage = any> = (
  internalOptions?: Partial<MarkConfig<Options, Storage>>,
) => Mark<Options, Storage>;
export type BaseMarkCreate<Options = any, Storage = any> = () => {
  baseMarkCreate: BaseMarkCreateFn<Options, Storage>;
  options: Partial<MarkConfig<Options, Storage>> & ForcedTiptapOptions<Options, Storage>;
};

export const createMarkBase = <Options = any, Storage = any>(
  options: Partial<MarkConfig<Options, Storage>> & ForcedTiptapOptions<Options, Storage>,
): BaseMarkCreate<Options, Storage> => {
  const baseMarkCreate = <T = Options, S = Storage>(internalOptions?: Partial<MarkConfig<T, S>>) =>
    Mark.create<T, S>({ ...(options as Partial<MarkConfig<T, S>>), ...(internalOptions ?? {}) });

  return () => ({ baseMarkCreate: baseMarkCreate<Options, Storage>, options });
};
