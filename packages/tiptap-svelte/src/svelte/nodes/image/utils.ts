import type { NodeViewProps } from "@tiptap/core";
import { encode } from "blurhash";
import { DEV } from "esm-env";
import { continuePasteScroll } from "#svelte/editorState/scrollCaretIntoView.ts";

export type UploadReturnType =
  | string
  | {
      id: string | number;
      src: string;
    };

export type FileError = {
  file: File | string;
  reason: "type" | "size" | "invalidBase64" | "base64NotAllowed";
};

export type ResizeDirection = "left" | "right";
export type ElementDimensions = { width: number; height: number };

export interface ImageState {
  src: string;
  imageLoaded: boolean;
  isZoomed: boolean;
  error: boolean;
  naturalSize: ElementDimensions;
}

export type FileMimeGroup = "video/*";

export type FileValidationOptions = {
  allowedMimeTypes: string[];
  maxFileSize?: number;
  maxFileSizeByMimeGroup?: Partial<Record<FileMimeGroup, number>>;
  /** When omitted or false, base64/data: inputs are rejected. */
  allowBase64?: boolean;
};

export type FileInput = File | { src: string | File; alt?: string; title?: string };

export interface IsUrlOptions {
  requireHostname: boolean;
  allowBase64?: boolean;
}
export const isUrl = (
  text: string,
  options: IsUrlOptions = {
    requireHostname: false,
  },
): boolean => {
  if (text.includes("\n")) return false;

  try {
    const url = new URL(text);
    const blockedProtocols = [
      "javascript:",
      "file:",
      "vbscript:",
      ...(options.allowBase64 ? [] : ["data:"]),
    ];

    if (blockedProtocols.includes(url.protocol)) return false;
    if (options.allowBase64 && url.protocol === "data:")
      return /^data:image\/[a-z]+;base64,/.test(text);
    if (url.hostname) return true;

    return (
      url.protocol !== "" &&
      (url.pathname.startsWith("//") || url.pathname.startsWith("http")) &&
      !options.requireHostname
    );
  } catch {
    return false;
  }
};

export interface SanitizeUrlOptions {
  allowBase64?: boolean;
}

export const sanitizeUrl = (
  url: string | null | undefined,
  options: SanitizeUrlOptions = {},
): string | undefined => {
  if (!url) return undefined;

  if (options.allowBase64 && url.startsWith("data:image")) {
    return isUrl(url, { requireHostname: false, allowBase64: true }) ? url : undefined;
  }

  return isUrl(url, {
    requireHostname: false,
    allowBase64: options.allowBase64,
  }) || /^(\/|#|mailto:|sms:|fax:|tel:)/.test(url)
    ? url
    : `https://${url}`;
};

export const blobUrlToBase64 = async (blobUrl: string): Promise<string> => {
  const response = await fetch(blobUrl);
  const blob = await response.blob();

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to convert Blob to base64"));
      }
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

export const randomId = (): string => Math.random().toString(36).slice(2, 11);

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (...args: unknown[]) => reject(args);
    img.src = src;
  });

export const blurhashImageFile = async (file: File) => {
  try {
    const imageUrl = URL.createObjectURL(file);
    const result = await encodeImageToBlurhash(imageUrl);
    URL.revokeObjectURL(imageUrl);
    return result;
  } catch (_error) {
    if (DEV) {
    }
    return undefined;
  }
};

// Cap the longest side of the canvas used to compute the blurhash. Blurhash
// only consumes a tiny downsampled view, so decoding a full-resolution bitmap
// for a large photo wastes hundreds of MB of memory for nothing.
const BLURHASH_MAX_DIMENSION = 128;
const BLURHASH_X_COMPONENTS = 4;
const BLURHASH_Y_COMPONENTS = 4;

export const encodeImageToBlurhash = async (
  imageUrl: string,
): Promise<{ hash: string; width: number; height: number }> => {
  const image = await loadImage(imageUrl);
  const longestSide = Math.max(image.width, image.height) || 1;
  const scale = Math.min(1, BLURHASH_MAX_DIMENSION / longestSide);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not get canvas 2d context");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const hash = encode(
    data,
    canvas.width,
    canvas.height,
    BLURHASH_X_COMPONENTS,
    BLURHASH_Y_COMPONENTS,
  );
  // Return the original natural dimensions so callers can size previews
  // accurately — the canvas is only a sampling buffer for the hash.
  return { hash, width: image.width, height: image.height };
};

/** Decode a data URL (e.g. from readAsDataURL) into a File with correct binary content. */
export const dataUrlToFile = (dataUrl: string, fileName: string): File => {
  const [header, base64Data] = dataUrl.split(",");
  const mimeMatch = header.match(/^data:([^;]+);/);
  const mimeType = mimeMatch ? mimeMatch[1] : "application/octet-stream";
  const byteCharacters = atob(base64Data);
  const byteArray = new Uint8Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteArray[i] = byteCharacters.charCodeAt(i);
  }
  const blob = new Blob([byteArray], { type: mimeType });
  return new File([blob], fileName, { type: mimeType });
};

export const fileToBase64 = (file: File | Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to convert File to base64"));
      }
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

// biome-ignore lint/complexity/useMaxParams: refactor ts later
const validateFileOrBase64 = <T extends FileInput>(
  input: File | string,
  options: FileValidationOptions,
  originalFile: T,
  validFiles: T[],
  errors: FileError[],
): void => {
  const { isValidType, isValidSize } = checkTypeAndSize(input, options);

  if (isValidType && isValidSize) {
    validFiles.push(originalFile);
  } else {
    if (!isValidType) errors.push({ file: input, reason: "type" });
    if (!isValidSize) errors.push({ file: input, reason: "size" });
  }
};

const maxFileSizeFor = (
  mimeType: string,
  { maxFileSize, maxFileSizeByMimeGroup = {} }: FileValidationOptions,
) =>
  Object.entries(maxFileSizeByMimeGroup).find(([group]) =>
    mimeType.startsWith(group.slice(0, -1)),
  )?.[1] ?? maxFileSize;

const checkTypeAndSize = (
  input: File | string,
  options: FileValidationOptions,
): { isValidType: boolean; isValidSize: boolean } => {
  const { allowedMimeTypes } = options;
  const mimeType = input instanceof File ? input.type : base64MimeType(input);
  const size = input instanceof File ? input.size : atob(input.split(",")[1]).length;
  const maxFileSize = maxFileSizeFor(mimeType, options);

  const isValidType =
    allowedMimeTypes.length === 0 ||
    allowedMimeTypes.includes(mimeType) ||
    allowedMimeTypes.includes(`${mimeType.split("/")[0]}/*`);

  const isValidSize = !maxFileSize || size <= maxFileSize;

  return { isValidType, isValidSize };
};

const base64MimeType = (encoded: string): string => {
  const result = encoded.match(/data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+).*,.*/);
  return result && result.length > 1 ? result[1] : "unknown";
};

const isBase64 = (str: string): boolean => {
  if (str.startsWith("data:")) {
    const matches = str.match(/^data:[^;]+;base64,(.+)$/);
    if (matches?.[1]) {
      // biome-ignore lint/style/noParameterAssign: i dont remember why this is assigned to, im going to fix this down the line
      [, str] = matches;
    } else {
      return false;
    }
  }

  try {
    return btoa(atob(str)) === str;
  } catch {
    return false;
  }
};

export const filterFiles = <T extends FileInput>(
  files: T[],
  options: FileValidationOptions,
): [T[], FileError[]] => {
  const validFiles: T[] = [];
  const errors: FileError[] = [];

  files.forEach((file) => {
    const actualFile = "src" in file ? file.src : file;

    if (actualFile instanceof File) {
      validateFileOrBase64(actualFile, options, file, validFiles, errors);
    } else if (typeof actualFile === "string") {
      if (isBase64(actualFile)) {
        if (options.allowBase64) {
          validateFileOrBase64(actualFile, options, file, validFiles, errors);
        } else {
          errors.push({ file: actualFile, reason: "base64NotAllowed" });
        }
      } else if (!sanitizeUrl(actualFile, { allowBase64: options.allowBase64 })) {
        errors.push({ file: actualFile, reason: "invalidBase64" });
      } else {
        validFiles.push(file);
      }
    }
  });

  return [validFiles, errors];
};

interface UpdateImageMetadataOptions extends Pick<NodeViewProps, "editor" | "getPos"> {
  attributes: Record<string, unknown>;
}

export const scrollAfterImageLoad = ({
  editor,
  getPos,
}: Pick<NodeViewProps, "editor" | "getPos">) => {
  const position = getPos();
  if (position === undefined || editor.isDestroyed) return;

  const node = editor.state.doc.nodeAt(position);
  const { selection } = editor.state;
  if (
    node &&
    selection.empty &&
    selection.$from.depth > 0 &&
    selection.$from.before() === position + node.nodeSize
  )
    continuePasteScroll(editor);
};

export const updateImageMetadata = ({ editor, getPos, attributes }: UpdateImageMetadataOptions) =>
  editor.commands.command(({ tr }) => {
    const position = getPos();
    if (position === undefined) return false;

    const node = tr.doc.nodeAt(position);
    if (!node) return false;

    tr.setNodeMarkup(position, undefined, { ...node.attrs, ...attributes }).setMeta(
      "addToHistory",
      false,
    );
    scrollAfterImageLoad({ editor, getPos });
    return true;
  });
