const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ESCAPES[c]);

const initialsOf = (label) => {
  const words = String(label || "").split(/\s+/).filter(Boolean);
  const pair = `${words[0]?.[0] || ""}${words[1]?.[0] || ""}`.toUpperCase();
  return pair || "IMG";
};

const hashHue = (s) => {
  let h = 0;
  for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
};

/**
 * Deterministic inline-SVG gradient placeholder (no network needed): works in
 * sandboxed previews, offline and when a seed URL dies.
 */
export function placeholderFor(label) {
  const letters = esc(initialsOf(label));
  const hue = hashHue(label || letters);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${hue},45%,38%)"/>` +
    `<stop offset="1" stop-color="hsl(${(hue + 40) % 360},50%,24%)"/>` +
    `</linearGradient></defs><rect width="640" height="400" fill="url(#g)"/>` +
    `<text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" ` +
    `font-family="system-ui,sans-serif" font-size="150" font-weight="700" ` +
    `fill="rgba(255,255,255,0.85)">${letters}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Global safety net for every <img>: capture-phase error listener (resource
 * errors don't bubble, but they do capture on document). A failing image is
 * swapped ONCE for its placeholder instead of showing a broken-image icon.
 * Returns the cleanup function for React effects.
 */
export function installImageFallback() {
  const onError = (event) => {
    const el = event.target;
    if (!el || el.tagName !== "IMG" || el.dataset.pfFallback) return;
    el.dataset.pfFallback = "1";
    const label =
      el.alt ||
      el.closest("td, li, article, div")?.textContent?.slice(0, 24) ||
      "image";
    el.src = placeholderFor(label);
  };
  document.addEventListener("error", onError, true);
  return () => document.removeEventListener("error", onError, true);
}
