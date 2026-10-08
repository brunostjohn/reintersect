import type { ReactNode } from "react";
import { createContext, useContext, useState } from "react";
import { Modal } from "react-native";
import { LightboxContent } from "@/components/media/LightboxContent";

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
  const close = () => setImage(null);

  return (
    <ImageLightboxContext.Provider value={{ open: setImage }}>
      {children}
      <Modal
        visible={image !== null}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={close}
      >
        {image ? <LightboxContent image={image} onClose={close} /> : null}
      </Modal>
    </ImageLightboxContext.Provider>
  );
};
