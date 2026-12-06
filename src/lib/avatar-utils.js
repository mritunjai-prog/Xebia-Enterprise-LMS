/**
 * Returns the uppercase first letter of a user's first name (ignoring honorifics like Dr., Mr., Ms., Prof.).
 */
export function getFirstNameInitial(name = "") {
  const cleaned = String(name)
    .trim()
    .replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, "")
    .trim();
  return (cleaned.charAt(0) || String(name).trim().charAt(0) || "U").toUpperCase();
}
