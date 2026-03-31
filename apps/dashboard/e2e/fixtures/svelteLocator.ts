interface DevStackEntry {
  file: string;
  type: "component" | "if" | "each" | "await" | "key" | "render";
  line: number;
  column: number;
  parent: DevStackEntry | null;
  componentTag?: string;
}

interface SvelteMeta {
  parent: DevStackEntry | null;
  loc: {
    // absolute path
    file: string;
    line: number;
    column: number;
  };
}

/**
 * Svelte locator engine
 */
export const createSvelteLocatorEngine = () => ({
  query(root: Element, selector: string) {
    const all = [...root.querySelectorAll("*")].filter(
      (el) => (el as Element & { __svelte_meta?: SvelteMeta }).__svelte_meta,
    ) as (Element & { __svelte_meta?: SvelteMeta })[];

    return all.find(
      (el) => el.__svelte_meta?.loc.file.split("/")?.pop()?.replace(".svelte", "") === selector,
    );
  },

  queryAll(root: Element, selector: string) {
    const all = [...root.querySelectorAll("*")].filter(
      (el) => (el as Element & { __svelte_meta?: SvelteMeta }).__svelte_meta,
    ) as (Element & { __svelte_meta?: SvelteMeta })[];

    return all.filter(
      (el) => el.__svelte_meta?.loc.file.split("/")?.pop()?.replace(".svelte", "") === selector,
    );
  },
});
