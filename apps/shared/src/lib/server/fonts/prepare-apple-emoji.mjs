import { createHash } from "node:crypto";
import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  readBitmapStrike,
  readSfntTables,
  writeBitmapStrikes,
  writeSfnt,
} from "./appleEmojiFont.ts";

const RELEASE_TAG = "macos-26-20260722-484daf4e";
const SOURCE_URL = new URL(
  `samuelngs/apple-emoji-ttf/releases/download/${RELEASE_TAG}/AppleColorEmoji-Linux.ttf`,
  "https://github.com/",
);
const SOURCE_SHA256 = "e37c7af6265ac4a0af6d57bc65e86109a776d9966e8343334557f63da482516f";
const STRIKE_PPEM = 64;
const PREPARED_SHA256 = "87b186247cdd92027cbf85ff4cfe6bd35fc1a21c9492ae7b5411f06ec724739c";

const outputPath = fileURLToPath(new URL("./AppleColorEmoji-64.ttf", import.meta.url));
const cachePath = fileURLToPath(
  new URL(`../../../../node_modules/.cache/apple-emoji/${RELEASE_TAG}.ttf`, import.meta.url),
);

const exists = (path) =>
  access(path).then(
    () => true,
    () => false,
  );

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const writeAtomically = async (path, bytes) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.tmp`, bytes);
  await rename(`${path}.tmp`, path);
};

const preparedFontIsCurrent = async () =>
  (await exists(outputPath)) && sha256(await readFile(outputPath)) === PREPARED_SHA256;

const cachedSource = async () => {
  if (!(await exists(cachePath))) return undefined;

  const bytes = new Uint8Array(await readFile(cachePath));

  return sha256(bytes) === SOURCE_SHA256 ? bytes : undefined;
};

const downloadSource = async () => {
  const response = await fetch(SOURCE_URL);

  if (!response.ok) throw new Error(`Downloading ${SOURCE_URL} failed with ${response.status}`);

  const bytes = new Uint8Array(await response.arrayBuffer());

  if (sha256(bytes) !== SOURCE_SHA256) {
    throw new Error(`${SOURCE_URL} does not match the pinned SHA-256 ${SOURCE_SHA256}`);
  }
  await writeAtomically(cachePath, bytes);

  return bytes;
};

if (await preparedFontIsCurrent()) {
  console.log(`Apple emoji font already prepared at ${outputPath}`);
} else {
  const source = (await cachedSource()) ?? (await downloadSource());
  const tables = readSfntTables(source);
  const strike = readBitmapStrike(tables.get("CBLC"), tables.get("CBDT"), STRIKE_PPEM);

  if (strike.ppem !== STRIKE_PPEM) {
    throw new Error(`Expected a ${STRIKE_PPEM}ppem strike, found ${strike.ppem}ppem`);
  }

  const { CBLC, CBDT } = writeBitmapStrikes([strike]);
  const font = writeSfnt(new Map([...tables, ["CBLC", CBLC], ["CBDT", CBDT]]));

  if (sha256(font) !== PREPARED_SHA256) {
    throw new Error(
      `The prepared Apple emoji font doesn't match the pinned SHA-256 ${PREPARED_SHA256}`,
    );
  }
  await writeAtomically(outputPath, font);
  console.log(
    `Wrote the ${STRIKE_PPEM}ppem Apple emoji font (${font.length} bytes) to ${outputPath}.`,
  );
}
