import type { ReactNode } from "react";
import { createContext, useContext, useState } from "react";
import { MediaGallery } from "@/components/media/LightboxContent";

export interface LightboxImage {
  uri: string;
  headers?: Record<string, string>;
  blurhash?: string | null;
  alt?: string | null;
}

interface ImageLightboxContextValue {
  open: (image: LightboxImage) => void;
}

const ImageLightboxContext = createContext<ImageLightboxContextValue>({ open: () => {} });

export const useImageLightbox = () => useContext(ImageLightboxContext);

export const ImageLightboxProvider = ({ children }: { children: ReactNode }) => {
  const [image, setImage] = useState<LightboxImage | null>(null);

  return (
    <ImageLightboxContext.Provider value={{ open: setImage }}>
      {children}
      <MediaGallery
        images={image ? [{ ...image, key: image.uri }] : []}
        openIndex={image ? 0 : null}
        onClose={() => setImage(null)}
      />
    </ImageLightboxContext.Provider>
  );
};
