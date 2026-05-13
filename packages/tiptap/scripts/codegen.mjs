import { spawn } from "node:child_process";
import { access } from "node:fs/promises";

const requiredOutputs = [
  new URL("../dist/index.mjs", import.meta.url),
  new URL("../dist/errors/index.js", import.meta.url),
  new URL("../dist/isomorphic/contentHelpers.js", import.meta.url),
  new URL("../dist/isomorphic/index.js", import.meta.url),
  new URL("../dist/isomorphic/validators.js", import.meta.url),
  new URL("../dist/lib/index.js", import.meta.url),
  new URL("../dist/lib/svelte/index.js", import.meta.url),
  new URL("../dist/react-native/index.js", import.meta.url),
  new URL("../dist/server/index.js", import.meta.url),
  new URL("../dist/svelte/index.js", import.meta.url),
  new URL("../dist/utils/index.mjs", import.meta.url),
  new URL("../dist/utils/browser.mjs", import.meta.url),
];

const hasRequiredOutputs = async () => {
  try {
    await Promise.all(requiredOutputs.map((output) => access(output)));
    return true;
  } catch {
    return false;
  }
};

if (await hasRequiredOutputs()) {
  process.exit(0);
}

const build = spawn("pnpm", ["run", "build"], { stdio: "inherit", shell: true });

build.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 1);
});
