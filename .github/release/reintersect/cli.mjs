#!/usr/bin/env node
import { readFile } from "node:fs/promises";

const sdkRoot = new URL(".", import.meta.resolve("@reintersect/sdk"));
const sdkManifest = JSON.parse(await readFile(new URL("package.json", sdkRoot), "utf8"));

await import(new URL(sdkManifest.bin.reintersect, sdkRoot).href);
