import type { CropArea, DispatchEvents } from "svelte-easy-crop";
import type { ReadableBoxedValues, WritableBoxedValues } from "#lib/utils.js";
import { Context } from "runed";
import { getCroppedImg } from "#lib/components/ui/image-cropper/utils.js";

export type ImageCropperRootProps = WritableBoxedValues<{
  src: string;
}> &
  ReadableBoxedValues<{
    id: string;
    maxOutputSize: number | undefined;
  }> & {
    onCropped: (blob: Blob) => void;
  };

class ImageCropperRootState {
  #createdUrls = $state<string[]>([]);
  #croppedUrl: string | undefined;

  open = $state(false);

  tempUrl = $state<string>();

  pixelCrop = $state<CropArea>();

  constructor(readonly opts: ImageCropperRootProps) {
    this.onUpload = this.onUpload.bind(this);
    this.onCancel = this.onCancel.bind(this);
    this.onCrop = this.onCrop.bind(this);
    this.dispose = this.dispose.bind(this);
  }

  onUpload(file: File) {
    this.#revokeCreatedUrls();
    this.tempUrl = URL.createObjectURL(file);
    this.#createdUrls.push(this.tempUrl);
    this.pixelCrop = undefined;
    this.open = true;
  }

  onCancel() {
    this.open = false;
  }

  async onCrop() {
    if (!(this.pixelCrop && this.tempUrl)) return;

    const blob = await getCroppedImg(this.tempUrl, this.pixelCrop, {
      maxOutputSize: this.opts.maxOutputSize.current,
    });

    this.#revokeCroppedUrl();
    this.#croppedUrl = URL.createObjectURL(blob);
    this.opts.src.current = this.#croppedUrl;

    this.open = false;

    this.opts.onCropped(blob);
  }

  get src() {
    return this.opts.src.current;
  }

  get id() {
    return this.opts.id.current;
  }

  #revokeCreatedUrls() {
    for (const url of this.#createdUrls) {
      URL.revokeObjectURL(url);
    }

    this.#createdUrls = [];
  }

  #revokeCroppedUrl() {
    if (!this.#croppedUrl) return;

    URL.revokeObjectURL(this.#croppedUrl);
    this.#croppedUrl = undefined;
  }

  dispose() {
    this.#revokeCreatedUrls();
    this.#revokeCroppedUrl();
  }
}

export type ImageCropperTriggerProps = ReadableBoxedValues<{
  id?: string;
}>;

class ImageCropperTriggerState {
  constructor(readonly rootState: ImageCropperRootState) {}
}

class ImageCropperPreviewState {
  constructor(readonly rootState: ImageCropperRootState) {}
}

class ImageCropperDialogState {
  constructor(readonly rootState: ImageCropperRootState) {}
}

class ImageCropperCropperState {
  constructor(readonly rootState: ImageCropperRootState) {
    this.onCropComplete = this.onCropComplete.bind(this);
  }

  onCropComplete(e: DispatchEvents["cropcomplete"]) {
    this.rootState.pixelCrop = e.pixels;
  }
}

class ImageCropperCropState {
  constructor(readonly rootState: ImageCropperRootState) {
    this.onclick = this.onclick.bind(this);
  }

  get ready() {
    const area = this.rootState.pixelCrop;

    return area !== undefined && area.width > 0 && area.height > 0;
  }

  onclick() {
    void this.rootState.onCrop();
  }
}

class ImageCropperCancelState {
  constructor(readonly rootState: ImageCropperRootState) {
    this.onclick = this.onclick.bind(this);
  }

  onclick() {
    this.rootState.onCancel();
  }
}

const ImageCropperRootContext = new Context<ImageCropperRootState>("ImageCropper.Root");

export const useImageCropperRoot = (props: ImageCropperRootProps) =>
  ImageCropperRootContext.set(new ImageCropperRootState(props));

export const useImageCropperTrigger = () => {
  const rootState = ImageCropperRootContext.get();

  return new ImageCropperTriggerState(rootState);
};

export const useImageCropperPreview = () => {
  const rootState = ImageCropperRootContext.get();

  return new ImageCropperPreviewState(rootState);
};

export const useImageCropperDialog = () => {
  const rootState = ImageCropperRootContext.get();

  return new ImageCropperDialogState(rootState);
};

export const useImageCropperCropper = () => {
  const rootState = ImageCropperRootContext.get();

  return new ImageCropperCropperState(rootState);
};

export const useImageCropperCrop = () => {
  const rootState = ImageCropperRootContext.get();

  return new ImageCropperCropState(rootState);
};

export const useImageCropperCancel = () => {
  const rootState = ImageCropperRootContext.get();

  return new ImageCropperCancelState(rootState);
};
