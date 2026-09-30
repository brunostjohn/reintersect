import type { BunPlugin } from "bun";
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const commitHash =
  process.env.RAILWAY_GIT_COMMIT_SHA ??
  execSync("git rev-parse --short HEAD").toString().replace("\n", "");

const targets = [
  { arch: "amd64", sharpCpu: "x64", target: "bun-linux-x64" },
  { arch: "arm64", sharpCpu: "arm64", target: "bun-linux-arm64" },
] as const;

const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
const sharpVersion: string = packageJson.dependencies.sharp;

if (!/^\d+\.\d+\.\d+$/.test(sharpVersion)) {
  throw new Error(`sharp must be pinned to an exact version, found "${sharpVersion}"`);
}

const rtcNodeVersion: string = JSON.parse(
  readFileSync("node_modules/@livekit/rtc-node/package.json", "utf8"),
).version;

if (!/^\d+\.\d+\.\d+$/.test(rtcNodeVersion)) {
  throw new Error(
    `@livekit/rtc-node must be pinned to an exact version, found "${rtcNodeVersion}"`,
  );
}

const RTC_NODE_BUNDLE_DIRECTORY = "node_modules/livekit-rtc-bundle";

const rtcNodeNativeBindingExternal: BunPlugin = {
  name: "rtc-node-native-binding-external",
  setup: (build) => {
    build.onResolve({ filter: /(\.node$)|(^@livekit\/rtc-ffi-bindings-)/ }, (args) => ({
      path: args.path,
      external: true,
    }));
  },
};

const stageSharp = (sharpCpu: string, runtimeDirectory: string) => {
  mkdirSync(runtimeDirectory, { recursive: true });
  writeFileSync(
    join(runtimeDirectory, "package.json"),
    JSON.stringify({ name: "background-jobs-runtime", private: true }),
  );
  execSync(`npm install --no-save --no-package-lock --no-audit --no-fund sharp@${sharpVersion}`, {
    cwd: runtimeDirectory,
    stdio: "inherit",
    env: {
      ...process.env,
      npm_config_os: "linux",
      npm_config_cpu: sharpCpu,
      npm_config_libc: "glibc",
    },
  });

  const sharpDist = join(runtimeDirectory, "node_modules/sharp/dist");
  const detectLibc = "../../detect-libc/lib/detect-libc.js";
  const rewrites = [
    ["libvips.cjs", "require('detect-libc')", `require('${detectLibc}')`],
    ["utility.cjs", "require('detect-libc')", `require('${detectLibc}')`],
    ["sharp.cjs", 'require("detect-libc")', `require("${detectLibc}")`],
    ["libvips.cjs", "require('semver')", "require('../../semver/index.js')"],
    ["colour.cjs", "require('@img/colour')", "require('../../@img/colour/index.cjs')"],
    [
      "sharp.cjs",
      `require("@img/sharp-linux-${sharpCpu}/sharp.node")`,
      `require("../../@img/sharp-linux-${sharpCpu}/index.cjs")`,
    ],
  ] as const;

  for (const [file, from, to] of rewrites) {
    const path = join(sharpDist, file);
    const source = readFileSync(path, "utf8");

    if (!source.includes(from)) {
      throw new Error(`sharp ${sharpVersion} staging: ${file} no longer contains ${from}`);
    }

    writeFileSync(path, source.replace(from, to));
  }
};

const stageRtcNode = async (sharpCpu: string, runtimeDirectory: string) => {
  const stagingDirectory = `app-dist/staging/rtc-node-linux-${sharpCpu}`;
  const bindingName = `rtc-node.linux-${sharpCpu}-gnu.node`;
  const bindingPath = join(
    stagingDirectory,
    `node_modules/@livekit/rtc-ffi-bindings-linux-${sharpCpu}-gnu/${bindingName}`,
  );
  const bundleDirectory = join(runtimeDirectory, RTC_NODE_BUNDLE_DIRECTORY);

  mkdirSync(stagingDirectory, { recursive: true });
  writeFileSync(
    join(stagingDirectory, "package.json"),
    JSON.stringify({ name: "background-jobs-rtc-node-staging", private: true }),
  );
  execSync(
    `npm install --no-save --no-package-lock --no-audit --no-fund @livekit/rtc-node@${rtcNodeVersion}`,
    {
      cwd: stagingDirectory,
      stdio: "inherit",
      env: {
        ...process.env,
        npm_config_os: "linux",
        npm_config_cpu: sharpCpu,
        npm_config_libc: "glibc",
      },
    },
  );

  if (!existsSync(bindingPath)) {
    throw new Error(
      `@livekit/rtc-node ${rtcNodeVersion} staging: ${bindingPath} was not installed`,
    );
  }

  const bundle = await Bun.build({
    entrypoints: [join(stagingDirectory, "node_modules/@livekit/rtc-node/dist/index.cjs")],
    target: "node",
    format: "cjs",
    plugins: [rtcNodeNativeBindingExternal],
  });
  const [entry] = bundle.outputs;

  if (!bundle.success || entry === undefined) {
    for (const log of bundle.logs) {
      console.error(log);
    }

    throw new Error(`@livekit/rtc-node ${rtcNodeVersion} staging: bundling the runtime failed`);
  }

  mkdirSync(bundleDirectory, { recursive: true });
  writeFileSync(join(bundleDirectory, "index.cjs"), await entry.text());
  copyFileSync(bindingPath, join(bundleDirectory, "rtc-node.node"));
  rmSync(stagingDirectory, { force: true, recursive: true });
};

rmSync("app-dist", { force: true, recursive: true });

for (const { arch, sharpCpu, target } of targets) {
  const result = await Bun.build({
    sourcemap: "linked",
    minify: true,
    entrypoints: ["./src/index.ts"],
    target: "bun",
    compile: {
      outfile: `app-dist/linux-${arch}/background-jobs`,
      target,
    },
    bytecode: true,
    format: "esm",
    external: ["@livekit/rtc-node"],
    define: {
      COMMIT_SHORT_SHA: `"${commitHash}"`,
    },
  });

  if (!result.success) {
    for (const log of result.logs) {
      console.error(log);
    }

    process.exit(1);
  }

  stageSharp(sharpCpu, `app-dist/runtime/linux-${arch}`);
  await stageRtcNode(sharpCpu, `app-dist/runtime/linux-${arch}`);
}
