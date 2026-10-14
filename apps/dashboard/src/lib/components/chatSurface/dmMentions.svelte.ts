import type { MentionAdapter, MentionSuggestionItem } from "@reintersect/tiptap-svelte";
import { setMentionAdapter, useOptionalMentionAdapter } from "@reintersect/tiptap-svelte";
import { Array } from "effect";

export const inDirectMessageScope = (
  items: ReadonlyArray<MentionSuggestionItem>,
  partnerId: string,
) => Array.filter(items, ({ type, id }) => type !== "person" || id === partnerId);

interface DmMentionAdapterOptions {
  readonly parent: MentionAdapter;
  readonly partnerId: () => string;
}

export const dmMentionAdapter = ({
  parent,
  partnerId,
}: DmMentionAdapterOptions): MentionAdapter => ({
  ...parent,
  search: async (query, options) =>
    inDirectMessageScope(await parent.search(query, options), partnerId()),
  ...(parent.instant === undefined
    ? {}
    : {
        instant: (query, options) =>
          inDirectMessageScope(parent.instant?.(query, options) ?? [], partnerId()),
      }),
  ...(parent.getDefaultItems === undefined
    ? {}
    : {
        getDefaultItems: () => {
          const defaults = parent.getDefaultItems?.() ?? { items: [], loading: false };

          return {
            loading: defaults.loading,
            items: inDirectMessageScope(defaults.items, partnerId()),
          };
        },
      }),
});

export const provideDmMentions = (partnerId: () => string) => {
  const parent = useOptionalMentionAdapter();

  if (parent === undefined) return;

  setMentionAdapter(dmMentionAdapter({ parent, partnerId }));
};
