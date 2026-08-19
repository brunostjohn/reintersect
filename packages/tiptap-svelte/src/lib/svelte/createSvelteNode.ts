import type { BaseNodeCreate } from "@reintersect/tiptap/lib";
import type { NodeConfig } from "@tiptap/core";
import type { Contexts, SvelteNodeOptions } from "#lib/svelte/types.ts";
import SvelteNodeViewRenderer from "#lib/svelte/svelteNodeViewRenderer.svelte.ts";

export const createSvelteNode = <Options = any, Storage = any>(
  base: BaseNodeCreate<Options & { contexts?: Contexts }, Storage>,
) => {
  const { baseNodeCreate, options } = base();

  return (
    extraSvelteOptions: SvelteNodeOptions<Options, Storage> &
      Omit<Partial<NodeConfig<Options, Storage>>, "addOptions">,
  ) =>
    baseNodeCreate({
      addOptions() {
        const topLevelOptions = this.parent?.() ?? ({} as Options & { contexts?: Contexts });
        const passedOptions = options as Partial<NodeConfig<Options, Storage>>;

        const extraOptions = extraSvelteOptions.addOptions?.bind({
          name: options.name,
          parent: () =>
            ({
              ...topLevelOptions,
              ...passedOptions,
            }) as Options & { contexts?: Contexts },
        })();

        return (
          (extraOptions as Options & { contexts?: Contexts }) ??
          ({} as Options & { contexts?: Contexts })
        );
      },
      addNodeView() {
        return SvelteNodeViewRenderer(extraSvelteOptions.component, this.options.contexts);
      },
    });
};
