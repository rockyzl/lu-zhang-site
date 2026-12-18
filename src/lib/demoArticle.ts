import { demos } from "../data/demos";
import type { Locale } from "./i18n";

/** The registry stores the English route. Its validator checks both published slugs. */
export function demoArticlePath(id: string, locale: Locale): string {
  const path = demos.find((demo) => demo.id === id)?.articlePath;
  if (!path) throw new Error(`Missing public article for demo: ${id}`);
  return locale === "zh" ? `/zh${path.slice(0, -1)}-zh/` : path;
}
