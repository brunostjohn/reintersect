import type { Editor } from "@tiptap/core";
import type { ImageOptions } from "@tiptap/extension-image";
import type { Attrs } from "@tiptap/pm/model";
import { Image as TiptapImage } from "@tiptap/extension-image";
import { ReplaceStep } from "@tiptap/pm/transform";
import {
  type FileError,
  type FileValidationOptions,
  filterFiles,
  randomId,
  type UploadReturnType,
} from "./utils";

export const MAX_IMAGE_WIDTH = 600;
export const MAX_IMAGE_HEIGHT = 400;
export const MIN_IMAGE_HEIGHT = 120;
export const MIN_IMAGE_WIDTH = 120;
export const IMAGE_ACTIONS_MERGE_WIDTH = 180;

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface PreferredImageDimensions {
  aspectRatio: number;
  preferredWidth: number;
  preferredHeight: number;
  shouldMergeActions: boolean;
}

export const getPreferredImageDimensions = ({
  width,
  height,
}: ImageDimensions): PreferredImageDimensions => {
  const aspectRatio = width / height;
  const preferredWidth = Math.min(MAX_IMAGE_WIDTH, MAX_IMAGE_HEIGHT * aspectRatio);

  return {
    aspectRatio,
    preferredWidth,
    preferredHeight: preferredWidth / aspectRatio,
    shouldMergeActions: preferredWidth <= IMAGE_ACTIONS_MERGE_WIDTH,
  };
};

export type ImageAction = "download" | "copyImage" | "copyLink";

export interface DownloadImageCommandProps {
  src: string;
  alt?: string;
}

export interface ImageActionProps extends DownloadImageCommandProps {
  action: ImageAction;
}

export interface SetImageAttrs {
  src: string | File;
  alt?: string;
  title?: string;
}

export interface ReplaceImagePlaceholderAttrs {
  id: string;
  title: string;
  src: string;
  blurhash?: string;
  width?: number;
  height?: number;
}

export interface CustomImageOptions
  extends ImageOptions,
    Omit<FileValidationOptions, "allowBase64"> {
  uploadFn?: (file: File, editor: Editor) => Promise<UploadReturnType>;
  onImageRemoved?: (props: Attrs) => void;
  onActionSuccess?: (props: ImageActionProps) => void;
  onActionError?: (error: Error, props: ImageActionProps) => void;
  downloadImage?: (props: ImageActionProps, options: CustomImageOptions) => Promise<void>;
  copyImage?: (props: ImageActionProps, options: CustomImageOptions) => Promise<void>;
  copyLink?: (props: ImageActionProps, options: CustomImageOptions) => Promise<void>;
  onValidationError?: (errors: FileError[]) => void;
  onToggle?: (editor: Editor, files: File[], pos: number) => void;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    setImages: {
      setImages: (attrs: SetImageAttrs[]) => ReturnType;
    };
    downloadImage: {
      downloadImage: (attrs: DownloadImageCommandProps) => ReturnType;
    };
    copyImage: {
      copyImage: (attrs: DownloadImageCommandProps) => ReturnType;
    };
    copyLink: {
      copyLink: (attrs: DownloadImageCommandProps) => ReturnType;
    };
    toggleImage: {
      toggleImage: () => ReturnType;
    };
    replaceImagePlaceholder: {
      replaceImagePlaceholder: (id: string, attrs: ReplaceImagePlaceholderAttrs) => ReturnType;
    };
  }
}

const handleError = (
  error: unknown,
  props: ImageActionProps,
  errorHandler?: (error: Error, props: ImageActionProps) => void,
): void => {
  const typedError = error instanceof Error ? error : new Error("Unknown error");
  errorHandler?.(typedError, props);
};

const handleDataUrl = (src: string): { blob: Blob; extension: string } => {
  const [header, base64Data] = src.split(",");
  const [, mimeType] = header.split(":");
  const [cleanMimeType] = mimeType.split(";");
  const [, extension] = cleanMimeType.split("/");
  const byteCharacters = atob(base64Data);
  const byteArray = new Uint8Array(byteCharacters.length);

  for (let i = 0; i < byteCharacters.length; i++) {
    byteArray[i] = byteCharacters.charCodeAt(i);
  }
  const blob = new Blob([byteArray], { type: cleanMimeType });
  return { blob, extension };
};

const handleImageUrl = async (src: string): Promise<{ blob: Blob; extension: string }> => {
  const response = await fetch(src);
  if (!response.ok) throw new Error("Failed to fetch image");
  const blob = await response.blob();
  const [, extension] = blob.type.split(/\/|\+/);
  return { blob, extension };
};

const fetchImageBlob = async (src: string): Promise<{ blob: Blob; extension: string }> =>
  src.startsWith("data:") ? handleDataUrl(src) : handleImageUrl(src);

const saveImage = (blob: Blob, name: string, extension: string): void => {
  const imageURL = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = imageURL;
  link.download = `${name}.${extension}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(imageURL);
};

const downloadImage = async (
  props: ImageActionProps,
  options: CustomImageOptions,
): Promise<void> => {
  const { src, alt } = props;
  const potentialName = alt || "image";

  try {
    const { blob, extension } = await fetchImageBlob(src);
    saveImage(blob, potentialName, extension);
    options.onActionSuccess?.({ ...props, action: "download" });
  } catch (error) {
    handleError(error, { ...props, action: "download" }, options.onActionError);
  }
};

const copyImage = async (props: ImageActionProps, options: CustomImageOptions): Promise<void> => {
  const { src } = props;
  try {
    const res = await fetch(src);
    const blob = await res.blob();
    await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
    options.onActionSuccess?.({ ...props, action: "copyImage" });
  } catch (error) {
    handleError(error, { ...props, action: "copyImage" }, options.onActionError);
  }
};

const copyLink = async (props: ImageActionProps, options: CustomImageOptions): Promise<void> => {
  const { src } = props;
  try {
    await navigator.clipboard.writeText(src);
    options.onActionSuccess?.({ ...props, action: "copyLink" });
  } catch (error) {
    handleError(error, { ...props, action: "copyLink" }, options.onActionError);
  }
};

export const Image = TiptapImage.extend<CustomImageOptions>({
  atom: true,

  addOptions() {
    const parent = this.parent?.();

    return {
      ...parent,
      allowBase64: false,
      HTMLAttributes: parent?.HTMLAttributes ?? {},
      resize: parent?.resize ?? false,
      inline: parent?.inline ?? false,
      allowedMimeTypes: [],
      maxFileSize: 0,
      uploadFn: undefined,
      onToggle: undefined,
      downloadImage: undefined,
      copyImage: undefined,
      copyLink: undefined,
    };
  },

  addAttributes() {
    return {
      src: {
        default: null,
      },
      alt: {
        default: null,
      },
      title: {
        default: null,
      },
      id: {
        default: null,
      },
      width: {
        default: null,
      },
      height: {
        default: null,
      },
      blurhash: {
        default: null,
      },
    };
  },

  addCommands() {
    return {
      setImages:
        (attrs) =>
        ({ commands }) => {
          const [validImages, errors] = filterFiles(attrs, {
            allowedMimeTypes: this.options.allowedMimeTypes,
            maxFileSize: this.options.maxFileSize,
            allowBase64: this.options.allowBase64,
          });

          if (errors.length > 0 && this.options.onValidationError) {
            this.options.onValidationError(errors);
          }

          if (validImages.length > 0) {
            return commands.insertContent(
              validImages.map((image) => {
                if (image.src instanceof File) {
                  const blobUrl = URL.createObjectURL(image.src);
                  const id = randomId();

                  return {
                    type: this.type.name,
                    attrs: {
                      id,
                      src: blobUrl,
                      alt: image.alt,
                      title: image.title,
                    },
                  };
                }
                return {
                  type: this.type.name,
                  attrs: {
                    id: randomId(),
                    src: image.src,
                    alt: image.alt,
                    title: image.title,
                  },
                };
              }),
            );
          }

          return false;
        },

      downloadImage: (attrs) => () => {
        const downloadFunc = this.options.downloadImage || downloadImage;
        void downloadFunc({ ...attrs, action: "download" }, this.options);
        return true;
      },

      copyImage: (attrs) => () => {
        const copyImageFunc = this.options.copyImage || copyImage;
        void copyImageFunc({ ...attrs, action: "copyImage" }, this.options);
        return true;
      },

      copyLink: (attrs) => () => {
        const copyLinkFunc = this.options.copyLink || copyLink;
        void copyLinkFunc({ ...attrs, action: "copyLink" }, this.options);
        return true;
      },

      toggleImage:
        () =>
        ({ editor }) => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = this.options.allowedMimeTypes.join(",");
          input.onchange = () => {
            const { files } = input;
            if (!files) return;

            const [validImages, errors] = filterFiles(Array.from(files), {
              allowedMimeTypes: this.options.allowedMimeTypes,
              maxFileSize: this.options.maxFileSize,
              allowBase64: this.options.allowBase64,
            });

            if (errors.length > 0 && this.options.onValidationError) {
              this.options.onValidationError(errors);
              return false;
            }

            if (validImages.length === 0) return false;

            if (this.options.onToggle) {
              this.options.onToggle(editor, validImages, editor.state.selection.from);
            }

            return false;
          };

          input.click();
          return true;
        },
      replaceImagePlaceholder:
        (id, attrs) =>
        ({ state, dispatch }) => {
          let from: number | null = null;
          state.doc.descendants((node, pos) => {
            if (node.type.name === "imagePlaceholder" && node.attrs.id === id) {
              from = pos;
              return false;
            }
          });
          if (from === null) return false;
          const to = from + 1;
          const imageNode = state.schema.nodes.image.create({
            id: attrs.id,
            title: attrs.title,
            src: attrs.src,
            blurhash: attrs.blurhash ?? null,
            width: attrs.width ?? null,
            height: attrs.height ?? null,
          });
          const tr = state.tr.replaceWith(from, to, imageNode).setMeta("addToHistory", false);
          if (dispatch) dispatch(tr);
          return true;
        },
    };
  },

  onTransaction({ transaction }) {
    transaction.steps.forEach((step) => {
      if (step instanceof ReplaceStep && step.slice.size === 0) {
        const deletedPages = transaction.before.content.cut(step.from, step.to);

        deletedPages.forEach((node) => {
          if (node.type.name === "image") {
            const { attrs } = node;

            if (attrs.src.startsWith("blob:")) {
              URL.revokeObjectURL(attrs.src);
            }

            this.options.onImageRemoved?.(attrs);
          }
        });
      }
    });
  },
});
