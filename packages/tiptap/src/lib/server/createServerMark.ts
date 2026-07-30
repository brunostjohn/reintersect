import type { MarkConfig } from "@tiptap/core";
import type { BaseMarkCreate } from "#lib/mark.ts";

export const createServerMark = <Options = any, Storage = any>(
  base: BaseMarkCreate<Options, Storage>,
) => {
  const { baseMarkCreate, options } = base();

  return (extraServerOptions?: Partial<MarkConfig<Options, Storage>>) =>
    baseMarkCreate(extraServerOptions);
};
