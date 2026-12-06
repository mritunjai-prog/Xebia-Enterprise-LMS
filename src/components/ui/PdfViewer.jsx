import { useEffect, useState } from "react";

function dataUrlToBlob(dataUrl) {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mime = mimeMatch ? mimeMatch[1] : "application/pdf";

  if (header.includes(";base64")) {
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

function withCleanPdfParams(src) {
  if (!src || src.startsWith("data:")) return src;
  return src.includes("#") ? src : `${src}#toolbar=0&navpanes=0&view=FitH`;
}

/**
 * Renders a PDF cleanly without browser toolbar/thumbnail sidebars.
 * Converts data: URLs to Blob URLs so Chromium's PDF viewer honors
 * #toolbar=0&navpanes=0&view=FitH.
 */
export function PdfViewer({ url, title = "PDF Viewer", className = "w-full h-full border-0 bg-white" }) {
  const [viewerSrc, setViewerSrc] = useState(() => withCleanPdfParams(url));

  useEffect(() => {
    if (!url) {
      setViewerSrc("");
      return;
    }
    if (!url.startsWith("data:")) {
      setViewerSrc(withCleanPdfParams(url));
      return;
    }
    let objectUrl = "";
    try {
      const blob = dataUrlToBlob(url);
      if (blob) {
        objectUrl = URL.createObjectURL(blob);
        setViewerSrc(withCleanPdfParams(objectUrl));
      } else {
        setViewerSrc(url);
      }
    } catch {
      setViewerSrc(url);
    }
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [url]);

  if (!viewerSrc) return null;
  return <iframe src={viewerSrc} className={className} title={title} />;
}
