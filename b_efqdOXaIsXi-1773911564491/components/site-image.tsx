import Image, { type ImageProps } from "next/image";
import { canOptimizeImage, imageSrc } from "@/lib/data";

type SiteImageProps = Omit<ImageProps, "src"> & {
  src?: string | null;
};

/**
 * next/image with a safe default: a resized copy is served when the host is allowed in
 * next.config.mjs, otherwise the original file. Pass `unoptimized` to force the original
 * (used for the large property photos, which are shown exactly as uploaded).
 */
export function SiteImage({ src, unoptimized, quality = 85, alt, ...props }: SiteImageProps) {
  const resolvedSrc = imageSrc(src);
  return (
    <Image
      src={resolvedSrc}
      alt={alt}
      quality={quality}
      unoptimized={unoptimized ?? !canOptimizeImage(resolvedSrc)}
      {...props}
    />
  );
}
