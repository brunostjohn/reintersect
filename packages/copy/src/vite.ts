import { fileURLToPath } from "node:url";
import { paraglideVitePlugin } from "@inlang/paraglide-js";

const PROJECT_PATH = fileURLToPath(new URL("../project.inlang", import.meta.url));

const OUTDIR_PATH = fileURLToPath(new URL("./paraglide", import.meta.url));

export const copyVitePlugin = () =>
  paraglideVitePlugin({
    project: PROJECT_PATH,
    outdir: OUTDIR_PATH,
    strategy: ["baseLocale"],
    emitTsDeclarations: false,
    cleanOutdir: false,
    outputStructure: "message-modules",
  });
