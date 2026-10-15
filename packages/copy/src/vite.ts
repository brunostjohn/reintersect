import type { Plugin } from "vite";
import { fileURLToPath } from "node:url";
import { paraglideVitePlugin } from "@inlang/paraglide-js";

const PROJECT_PATH = fileURLToPath(new URL("../project.inlang", import.meta.url));

export const copyVitePlugin = () => {
  const isProduction = process.env.NODE_ENV === "production";
  const outdir = fileURLToPath(
    new URL(isProduction ? "./paraglide" : "./paraglide-vite", import.meta.url),
  );

  return [
    paraglideVitePlugin({
      project: PROJECT_PATH,
      outdir,
      strategy: ["baseLocale"],
      emitTsDeclarations: false,
      cleanOutdir: false,
      outputStructure: isProduction ? "message-modules" : "locale-modules",
    }),
    {
      name: "reintersect-copy-output",
      config: () => ({
        resolve: {
          alias: [
            { find: /^@reintersect\/copy\/messages$/u, replacement: `${outdir}/messages.js` },
            { find: /^@reintersect\/copy\/runtime$/u, replacement: `${outdir}/runtime.js` },
          ],
        },
      }),
    } satisfies Plugin,
    {
      name: "reintersect-copy-development-maps",
      apply: "serve",
      transform: {
        order: "post",
        handler(code, id) {
          if (!id.startsWith(`${outdir}/`)) return;

          return {
            code: `${code}\n`,
            map: { version: 3, sources: [], names: [], mappings: "" },
          };
        },
      },
    } satisfies Plugin,
  ];
};
