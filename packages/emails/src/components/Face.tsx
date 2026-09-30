import type { EmailSender } from "#types";
import { Img } from "react-email";
import { emailFaceUrl } from "#assets";
import { useEmailShell } from "#context";

interface FaceImageProps extends EmailSender {
  readonly size: number;
}

export const FaceImage = ({ name, seed, photoUrl, size }: FaceImageProps) => {
  const { assetOrigin } = useEmailShell();

  return (
    <Img
      src={photoUrl ?? emailFaceUrl({ origin: assetOrigin, seed, name })}
      width={size}
      height={size}
      alt={name}
      style={{ borderRadius: "50%", objectFit: "cover" }}
    />
  );
};
