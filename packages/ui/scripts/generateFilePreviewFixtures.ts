import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  buildBinary,
  buildCsv,
  buildDocx,
  buildMp3,
  buildOds,
  buildOdt,
  buildPages,
  buildPdf,
  buildPptx,
  buildWav,
  buildXlsx,
  SAMPLE_CONFIG,
  SAMPLE_MARKDOWN,
  SAMPLE_TYPESCRIPT,
} from "./filePreviewFixtures";

interface Fixture {
  readonly key: string;
  readonly fileName: string;
  readonly diskName?: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

const PACKAGE_ROOT = resolve(import.meta.dirname, "..");
const FIXTURES_DIR = join(PACKAGE_ROOT, "src/lib/components/ui/file-preview/fixtures");
const PNPM_STORE = resolve(PACKAGE_ROOT, "../../node_modules/.pnpm");
const MAX_FIXTURE_BYTES = 60 * 1024;

const storePackageFile = async (prefix: string, packagePath: string) => {
  const entries = await readdir(PNPM_STORE);
  const directory = entries
    .filter((entry) => entry.startsWith(prefix))
    .sort()
    .at(-1);

  if (!directory) throw new Error(`Missing ${prefix} in the pnpm store`);

  return new Uint8Array(await readFile(join(PNPM_STORE, directory, "node_modules", packagePath)));
};

const text = (value: string) => new TextEncoder().encode(value);

const buildFixtures = async () => {
  const pdf = buildPdf();
  const mp3 = buildMp3();

  const fixtures: ReadonlyArray<Fixture> = [
    { key: "pdf", fileName: "sample.pdf", mimeType: "application/pdf", bytes: pdf },
    {
      key: "xlsx",
      fileName: "sample.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      bytes: buildXlsx(),
    },
    { key: "csv", fileName: "sample.csv", mimeType: "text/csv", bytes: buildCsv() },
    {
      key: "ods",
      fileName: "sample.ods",
      mimeType: "application/vnd.oasis.opendocument.spreadsheet",
      bytes: await buildOds(),
    },
    {
      key: "odt",
      fileName: "sample.odt",
      mimeType: "application/vnd.oasis.opendocument.text",
      bytes: await buildOdt(),
    },
    {
      key: "docx",
      fileName: "sample.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      bytes: buildDocx(),
    },
    {
      key: "pptx",
      fileName: "sample.pptx",
      mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      bytes: buildPptx(),
    },
    {
      key: "pages",
      fileName: "sample.pages",
      mimeType: "application/vnd.apple.pages",
      bytes: buildPages(pdf),
    },
    { key: "wav", fileName: "sample.wav", mimeType: "audio/wav", bytes: buildWav() },
    ...(mp3 ? [{ key: "mp3", fileName: "sample.mp3", mimeType: "audio/mpeg", bytes: mp3 }] : []),
    {
      key: "ttf",
      fileName: "sample.ttf",
      mimeType: "font/ttf",
      bytes: await storePackageFile("katex@", "katex/dist/fonts/KaTeX_SansSerif-Regular.ttf"),
    },
    {
      key: "woff2",
      fileName: "sample-variable.woff2",
      mimeType: "font/woff2",
      bytes: await storePackageFile(
        "@fontsource-variable+geist@",
        "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
      ),
    },
    {
      key: "ts",
      fileName: "sample.ts",
      diskName: "sample.ts.txt",
      mimeType: "application/typescript",
      bytes: text(SAMPLE_TYPESCRIPT),
    },
    { key: "md", fileName: "sample.md", mimeType: "text/markdown", bytes: text(SAMPLE_MARKDOWN) },
    {
      key: "bin",
      fileName: "sample.bin",
      mimeType: "application/octet-stream",
      bytes: buildBinary(),
    },
    { key: "cfg", fileName: "sample-unknown-text.cfg", mimeType: "", bytes: text(SAMPLE_CONFIG) },
  ];

  if (!mp3) console.warn("ffmpeg is not on PATH, skipping sample.mp3");

  return fixtures;
};

const fixtures = await buildFixtures();
const oversized = fixtures.filter(({ bytes }) => bytes.byteLength >= MAX_FIXTURE_BYTES);

if (oversized.length > 0) {
  throw new Error(`Fixtures over 60 KB: ${oversized.map(({ fileName }) => fileName).join(", ")}`);
}

const manifest = Object.fromEntries(
  fixtures.map(({ key, fileName, mimeType, bytes }) => [
    key,
    { fileName, mimeType, size: bytes.byteLength },
  ]),
);
const licence = await storePackageFile(
  "@fontsource-variable+geist@",
  "@fontsource-variable/geist/LICENSE",
);

await mkdir(FIXTURES_DIR, { recursive: true });
await Promise.all([
  ...fixtures.map(({ fileName, diskName, bytes }) =>
    writeFile(join(FIXTURES_DIR, diskName ?? fileName), bytes),
  ),
  writeFile(join(FIXTURES_DIR, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`),
  writeFile(join(FIXTURES_DIR, "OFL.txt"), licence),
]);

console.log(`Wrote ${fixtures.length} fixtures to ${FIXTURES_DIR}`);
