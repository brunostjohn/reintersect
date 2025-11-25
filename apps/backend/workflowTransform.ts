import type { BunPlugin } from "bun";
import { join } from "node:path";
import { LocalBuilder } from "./workflowBuilder";

export function workflowTransformPlugin(): BunPlugin {
  return {
    name: "workflow-transform-plugin",
    async setup(build) {
      const { workflows } = await import("./.workflows/manifest.debug.json", {
        with: { type: "json" },
      });

      const workflowFunctionsMap = new Map<string, Record<string, { workflowId: string }>>();

      for (const [file, workflowFunctions] of Object.entries(workflows)) {
        const fullPath = join(process.cwd(), file);
        workflowFunctionsMap.set(fullPath, workflowFunctions);
      }

      build.onStart?.(async () => {
        await new LocalBuilder().build();
      });

      build.onLoad({ filter: /\.(ts)$/ }, async ({ path, namespace, loader }) => {
        const source = await Bun.file(path).text();

        if (!source.match(/(use step|use workflow)/)) {
          return { contents: source, loader, namespace };
        }

        const workflowFunctions = workflowFunctionsMap.get(path);
        if (!workflowFunctions) {
          return { contents: source, loader, namespace };
        }

        const workflowIdLines = Object.entries(workflowFunctions)
          .map(([fnName, { workflowId }]) => `${fnName}.workflowId = "${workflowId}";`)
          .join("\n");
        return { contents: `${source}\n${workflowIdLines}`, loader };
      });
    },
  };
}
