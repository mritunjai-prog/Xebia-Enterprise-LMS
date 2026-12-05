import React, { useEffect, useState } from "react";

/**
 * Resolves a batch icon string into a loadable image URL or data URI,
 * returning null for emoji/text icons.
 */
export function resolveBatchImageSrc(icon) {
  if (typeof icon !== "string") return null;
  const trimmed = icon.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("data:image") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("/")
  ) {
    return trimmed;
  }
  if (trimmed.startsWith("www.")) {
    return `https://${trimmed}`;
  }
  if (/\.(jpeg|jpg|gif|png|svg|webp)(\?.*)?$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Renders a batch cover image (with no-referrer hotlink support) or emoji fallback.
 */
export function BatchCover({
  icon,
  alt = "",
  className = "w-full h-full object-cover",
  fallbackClassName = "w-full h-full bg-gradient-to-br from-[#6C1D5F]/10 via-[#84117C]/5 to-[#01AC9F]/10 flex items-center justify-center",
  emojiClassName = "text-3xl",
  fallbackEmoji = "📚",
}) {
  const imgSrc = resolveBatchImageSrc(icon);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imgSrc]);

  if (imgSrc && !failed) {
    return (
      <img
        src={imgSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        className={className}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div className={fallbackClassName}>
      <span className={emojiClassName}>{imgSrc ? fallbackEmoji : icon || fallbackEmoji}</span>
    </div>
  );
}

/**
 * Compresses an uploaded image file to a compact data URI (max 800px wide)
 * so batch cover images persist reliably to the backend and database.
 */
export function compressImageToDataUrl(file, maxWidth = 800, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result;
      if (typeof rawDataUrl !== "string") {
        reject(new Error("Invalid image data."));
        return;
      }
      // Small images (< 250KB) keep original quality cleanly
      if (rawDataUrl.length < 320 * 1024) {
        resolve(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
