import type { BaseMarkCreate } from "@reintersect/tiptap/lib";
import type { MarkConfig } from "@tiptap/core";
import type { Contexts, SvelteMarkOptions } from "#lib/svelte/types.ts";
import { SvelteMarkViewRenderer } from "#lib/svelte/svelteMarkViewRenderer.svelte.ts";

export const createSvelteMark = <Options = any, Storage = any>(
  base: BaseMarkCreate<Options & { contexts?: Contexts }, Storage>,
) => {
  const { baseMarkCreate, options } = base();

  return (
    extraSvelteOptions: SvelteMarkOptions<Options, Storage> & Partial<MarkConfig<Options, Storage>>,
  ) =>
    baseMarkCreate({
      addOptions() {
        const topLevelOptions = this.parent?.() ?? ({} as Options & { contexts?: Contexts });
        const passedOptions = options as Partial<MarkConfig<Options, Storage>>;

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
      addMarkView() {
        return SvelteMarkViewRenderer(extraSvelteOptions.component, this.options.contexts);
      },
    });
};
