"use client";

import { useState, type SyntheticEvent } from "react";

const prevent = (e: SyntheticEvent) => e.preventDefault();

/**
 * Spread on an artwork preview (or its container) so there is no right-click menu and it cannot be dragged out.
 * The real protection is that the API only sends customers a small preview image, never the print file.
 */
export const noSaveProps = { onContextMenu: prevent, onDragStart: prevent };

type Props = {
  src: string;
  alt?: string;
  className?: string;
};

export default function ArtworkPreviewImage({ src, alt = "", className = "" }: Props) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) {
    return (
      <span className="flex items-center justify-center p-1 text-center text-[10px] leading-tight text-gray-500">
        No preview
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      draggable={false}
      onError={() => setFailedSrc(src)}
      className={`select-none [-webkit-touch-callout:none] ${className}`}
      {...noSaveProps}
    />
  );
}
