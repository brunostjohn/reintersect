import fs from "node:fs/promises";
import pathLib from "node:path";

export const recursiveWrite = async (path: string, content: string) => {
  await fs.mkdir(pathLib.dirname(path), {
    recursive: true,
  });

  await fs.writeFile(path, content);
};
