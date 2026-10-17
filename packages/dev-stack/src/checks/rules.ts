import type { CheckWorkspace } from "#checks/types";
import { createHash } from "node:crypto";
import { SOURCE_TEST_INPUTS } from "#checks/sourceInputs";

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

interface SourceReadingTestOptions {
  readonly file: string;
  readonly source: string;
  readonly changed: readonly string[];
}

export const affectedSourceReadingTest = ({ file, source, changed }: SourceReadingTestOptions) => {
  const declaration = SOURCE_TEST_INPUTS[file];
  if (!declaration) return isSourceReadingTest(source);
  if (createHash("sha256").update(source).digest("hex") !== declaration.sourceHash) return true;

  return changed.some(
    (changedFile) =>
      changedFile === file ||
      declaration.inputs.some((input) =>
        input.endsWith("/") ? changedFile.startsWith(input) : changedFile === input,
      ),
  );
};

export const supportsRelated = (project: CheckWorkspace, changed: readonly string[]) => {
  if (!project.scripts["test:changed"]) return false;
  if (!project.scripts.test?.includes("jest") && project.name !== "@reintersect/tiptap-svelte")
    return true;

  return changed.every((file) => file.startsWith(`${project.directory}/`));
};
