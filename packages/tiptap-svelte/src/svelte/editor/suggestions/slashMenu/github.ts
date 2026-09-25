import type { ReferenceSlashCommand } from "#svelte/nodes/externalReference/providers/types.ts";
import { m } from "@reintersect/copy/messages";
import GithubIcon from "#svelte/nodes/externalReference/GithubIcon.svelte";
import GithubSearch from "./GithubSearch.svelte";
import { githubSearchQuery } from "./searchQueries";

export const githubSlashCommand: ReferenceSlashCommand = {
  provider: "github",
  item: {
    title: m.editor_references_github_provider_label(),
    description: m.editor_slash_github_description(),
    alias: ["github", "repo", "pr", "code"],
    icon: GithubIcon,
    command: ({ editor, range }) => editor.chain().focus().insertContentAt(range, "/github ").run(),
  },
  parseQuery: githubSearchQuery,
  available: ({ adapter }) => adapter?.searchGithubQueryOptions !== undefined,
  Search: GithubSearch,
};
