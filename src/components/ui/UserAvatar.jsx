import { useState } from "react";

const initialsOf = (name) =>
  String(name || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

/**
 * Dashboard avatar with a guaranteed-clean placeholder: only user-uploaded
 * images (data: URLs from the profile uploader) render as photos — seeded
 * dummy faces and dead URLs never do. A failed load degrades to the same
 * initials placeholder, so no broken-image icon can ever appear. The parent
 * supplies sizing/colour through `className`; the span fills that box.
 */
export const UserAvatar = ({ name, src, className = "", imgClassName = "" }) => {
  const [failed, setFailed] = useState(false);
  const real = typeof src === "string" && src.startsWith("data:") && !failed;
  return (
    <span
      className={`flex items-center justify-center overflow-hidden ${className}`}
    >
      {real ? (
        <img
          src={src}
          alt={name || ""}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`h-full w-full object-cover ${imgClassName}`}
        />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
};
