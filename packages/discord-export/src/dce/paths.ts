import type { DceAssetLocation } from "./types.ts";
import { Array } from "effect";

const REMOTE_URL = /^https?:\/\//i;

const ABSOLUTE_PATH = /^(?:\/|[A-Za-z]:\/)/;

const directoryOf = (entryName: string) => entryName.slice(0, entryName.lastIndexOf("/") + 1);

const normalizePath = (path: string) =>
  Array.reduce(path.split("/"), Array.empty<string>(), (segments, segment) => {
    if (segment === "" || segment === ".") return segments;
    if (segment === "..") return segments.slice(0, -1);

    return [...segments, segment];
  }).join("/");

export const assetLocation = (
  entryName: string,
  raw: string | null | undefined,
): DceAssetLocation => {
  const value = (raw ?? "").trim();

  if (value.length === 0) return { url: null, localPath: null };
  if (REMOTE_URL.test(value)) return { url: value, localPath: null };

  const path = value.replaceAll("\\", "/");

  if (ABSOLUTE_PATH.test(path)) return { url: null, localPath: null };

  return { url: null, localPath: normalizePath(`${directoryOf(entryName)}${path}`) };
};

export const assetUrl = (entryName: string, raw: string | null | undefined) => {
  const location = assetLocation(entryName, raw);

  return location.url ?? location.localPath;
};
