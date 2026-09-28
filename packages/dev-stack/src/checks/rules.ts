import type { CheckWorkspace } from "#checks/types";

export const isDocumentation = (file: string) =>
  /^(docs|\.agents|\.codex|\.impeccable)\//.test(file) || /(^|\/)(AGENTS|CLAUDE)\.md$/.test(file);

export const ownerOf = (file: string, projects: readonly CheckWorkspace[]) =>
  projects.find((project) => file.startsWith(`${project.directory}/`));

export const needsFullTests = (file: string, project: CheckWorkspace) =>
  !(
    /\.(?:[cm]?[jt]sx?|svelte|css)$/.test(file) &&
    /^(?:src|app|components|hooks|lib)\//.test(file.slice(project.directory.length + 1))
  ) ||
  /(?:^|\/)[^/]*(?:config|setup)[^/]*(?:\/|\.[^/]+$)/i.test(file) ||
  Boolean(
    project.scripts["db:generate"] ||
      (project.scripts.codegen && project.name !== "@reintersect/ui"),
  );

export const isSourceReadingTest = (source: string) =>
  /(?:node:fs|from\s+["']fs(?:\/promises)?["']|require\(["']fs|readFile(?:Sync|String)?\s*\(|Bun\.file\s*\(|import\.meta\.glob\s*\()/m.test(
    source,
  );

export const supportsRelated = (project: CheckWorkspace, changed: readonly string[]) => {
  if (!project.scripts["test:changed"]) return false;
  if (!project.scripts.test?.includes("jest") && project.name !== "@reintersect/tiptap-svelte")
    return true;

  return changed.every((file) => file.startsWith(`${project.directory}/`));
};
