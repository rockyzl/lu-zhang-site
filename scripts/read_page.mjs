import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "parse5";

// Parse the generated document, never markup inside a script, template or comment.
export function readPage(dir, route) {
  const file = join(dir, decodeURIComponent(route), "index.html");
  const document = parse(readFileSync(file, "utf8"));
  const html = document.childNodes.find(node => node.tagName === "html");
  const head = html.childNodes.find(node => node.tagName === "head");
  const tags = name => head.childNodes.filter(node => node.tagName === name).map(attributes);
  const links = tags("link");
  const alternates = links
    .filter(link => link.rel === "alternate" && link.hreflang)
    .map(link => ({ lang: link.hreflang, url: link.href }));
  return { html, head, links, alternates, meta: tags("meta"), base: tags("base")[0]?.href };
}

export function attributes(node) {
  return Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
}
