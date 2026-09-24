import type { ReferenceSlashCommand } from "#svelte/nodes/externalReference/providers/types.ts";
import GithubIcon from "#svelte/nodes/externalReference/GithubIcon.svelte";
import GithubSearch from "./GithubSearch.svelte";
import { githubSearchQuery } from "./searchQueries";

export const githubSlashCommand: ReferenceSlashCommand = {
  provider: "github",
  item: {
    title: "GitHub",
    description: "Find a repository, issue, pull request or file",
    alias: ["github", "repo", "pr", "code"],
    icon: GithubIcon,
    command: ({ editor, range }) => editor.chain().focus().insertContentAt(range, "/github ").run(),
  },
  parseQuery: githubSearchQuery,
  available: ({ adapter }) => adapter?.searchGithubQueryOptions !== undefined,
  Search: GithubSearch,
};
