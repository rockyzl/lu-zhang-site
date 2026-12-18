import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { readPage } from "./scripts/read_page.mjs";

const base = process.env.ASTRO_BASE ?? "/";
const outDir = "./dist";

export default defineConfig({
  site: process.env.ASTRO_SITE ?? "https://sciencesloop.com",
  base,
  outDir,
  build: { format: "directory" },
  // The "Field Notes" nav + section brand the blog index; its route is /blog/.
  // Make the brand-matching URL resolve instead of 404 (both locales).
  redirects: {
    "/field-notes/": "/blog/",
    "/zh/field-notes/": "/zh/blog/",
  },
  integrations: [
    sitemap({
      filter: (page) => !page.includes("/zh/zh/"),
      // Astro's prefix matching misses translated posts with different slugs.
      // Use the rendered language pairs, excluding the HTML-only fallback.
      serialize(item) {
        const route = new URL(item.url).pathname.slice(base.length);
        const { alternates } = readPage(outDir, route);
        return { ...item, links: alternates.filter(({ lang }) => lang !== "x-default") };
      },
    }),
  ],
});
