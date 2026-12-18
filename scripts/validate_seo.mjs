// Run after astro build, or compare a prior build with npm run seo:check -- /path/to/dist.
import { createReadStream, readFileSync, readdirSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { parseSitemap, parseSitemapIndex } from "sitemap";
import { attributes, readPage } from "./read_page.mjs";

const dir = process.argv[2] ?? "dist";
const site = new URL(process.env.ASTRO_SITE ?? "https://sciencesloop.com");
const base = (process.env.ASTRO_BASE ?? "/").replace(/\/+$/, "");
const absolute = route => new URL(base + route, site).href;
const isFile = file => statSync(file, { throwIfNoEntry: false })?.isFile();
const channel = "https://www.youtube.com/@SciencesLoop";
const textOf = node => node?.nodeName === "#text" ? node.value : (node?.childNodes ?? []).map(textOf).join("");
const errors = [];
function check(condition, message) {
  if (!condition) errors.push(message);
}

const robots = readFileSync(join(dir, "robots.txt"), "utf8");
check(robots.includes("Sitemap: " + absolute("/sitemap-index.xml")), "robots.txt is missing the sitemap index");
check(!/^disallow:\s*\/\s*$/im.test(robots), "robots.txt blocks the site");

const index = await parseSitemapIndex(createReadStream(join(dir, "sitemap-index.xml")));
const sitemap = new Map();
for (const { url } of index) {
  if (!url.startsWith(absolute("/"))) throw new Error("Unexpected sitemap URL " + url);
  const entries = await parseSitemap(createReadStream(join(dir, url.slice(absolute("/").length))));
  for (const entry of entries) {
    check(!sitemap.has(entry.url), "Duplicate sitemap URL " + entry.url);
    sitemap.set(entry.url, entry.links);
  }
}

// Enumerate output independently so a missing sitemap entry or a missing pair fails too.
const pages = new Map();
const descriptions = new Map();
let internalLinks = 0;
for (const file of readdirSync(dir, { recursive: true })) {
  if (file.split(sep).at(-1) !== "index.html" || isFile(join("public", file))) continue;
  const route = "/" + file.split(sep).join("/").slice(0, -"index.html".length);
  const { html, head, links, meta, alternates, base: baseHref } = readPage(dir, route);
  const url = absolute(route);
  if (meta.some(m => m["http-equiv"] === "refresh")) {
    check(!sitemap.has(url), route + " redirect in sitemap");
    continue;
  }
  const zh = route.startsWith("/zh/");
  const lang = zh ? "zh-CN" : "en";
  check(attributes(html).lang === lang, route + " wrong html lang");
  check(sitemap.has(url), route + " missing from sitemap");
  const canonical = links.filter(l => l.rel === "canonical");
  check(canonical.length === 1 && canonical[0].href === url, route + " missing, duplicate or incorrect canonical");
  check(!meta.some(m => /^(robots|googlebot|bingbot)$/i.test(m.name) && /\b(noindex|none)\b/i.test(m.content)),
    route + " blocked from indexing");
  const titles = head.childNodes.filter(n => n.tagName === "title");
  check(titles.length === 1 && titles[0].childNodes[0]?.value.trim(), route + " missing or duplicate title");
  const desc = meta.filter(m => m.name === "description");
  const text = desc[0]?.content?.trim() ?? "";
  check(desc.length === 1 && text, route + " missing or duplicate description");
  check(!zh || /\p{Script=Han}/u.test(text), route + " missing Chinese description");
  check(!descriptions.has(text), route + " repeats description of " + descriptions.get(text));
  descriptions.set(text, route);
  // Standalone print CV and embedded workbench templates have no social cards.
  const standalone = route === "/cv/" || /^\/(zh\/)?agent\/battery-research\/$/.test(route);
  for (const key of ["og:description", "twitter:description"]) {
    const tags = meta.filter(m => (m.property ?? m.name) === key);
    if (!standalone || tags.length) check(tags.length === 1 && tags[0].content === text, route + " inconsistent " + key);
  }
  const home = route === "/" || route === "/zh/";
  const about = route === "/about/" || route === "/zh/about/";
  if (home || about) {
    const entities = head.childNodes.filter(n => n.tagName === "script" && attributes(n).type === "application/ld+json")
      .map(n => JSON.parse(n.childNodes[0].value));
    const sites = entities.filter(e => e["@type"] === "WebSite");
    const orgs = entities.filter(e => e["@type"] === "Organization");
    const [org] = orgs;
    check(sites.length === (route === "/" ? 1 : 0), route + " expected one WebSite at the domain root only");
    if (route === "/") {
      check(sites[0]?.name === "SciencesLoop" && sites[0].url === url && org?.["@id"] &&
        sites[0].publisher?.["@id"] === org["@id"], "Check WebSite and publisher on /");
    }
    check(orgs.length === (home ? 1 : 0), route + " unexpected Organization count");
    if (home) {
      check(/^SciencesLoop\b/.test(textOf(titles[0])) &&
        meta.some(m => m.property === "og:site_name" && m.content === "SciencesLoop"), route + " inconsistent brand title or site name");
      check(org?.name === "SciencesLoop" && org.url === absolute("/") && org.sameAs?.length === 1 && org.sameAs[0] === channel,
        route + " expected the official channel on Organization");
      const logo = "/images/scientificloop-logo-512.png";
      check(org?.logo === absolute(logo) && isFile(join(dir, logo)), route + " missing organization logo");
      check(org?.founder?.["@type"] === "Person" && org.founder.name === "Lu Zhang" &&
        org.founder.sameAs?.length && !org.founder.sameAs.includes(channel), route + " check the founder's identity and profiles");
    }
    check(!entities.some(e => e["@type"] === "Person" && e.sameAs?.includes(channel)),
      route + " organization channel listed as a personal profile");
  }

  const anchors = [], ids = new Set(), bodyLinks = new Set();
  let intro = "", hasChannel = false;
  function visit(node, inMain = false) {
    if (!node.tagName) return;
    const attr = attributes(node);
    if (attr.id) ids.add(attr.id);
    if (inMain && (home || about) && attr.class?.split(/\s+/).includes(home ? "sf-lede" : "ab-intro")) intro = textOf(node);
    if (node.tagName === "a" && attr.href != null) {
      const target = new URL(attr.href, new URL(baseHref ?? url, url));
      if (inMain && target.href === channel && textOf(node).includes("SciencesLoop")) hasChannel = true;
      if (target.origin === site.origin) {
        anchors.push({ target, launcher: "data-loopi-launch" in attr });
        if (inMain && !attr.rel?.includes("nofollow")) bodyLinks.add(target.href);
      }
    }
    for (const child of node.childNodes) visit(child, inMain || node.tagName === "main");
  }
  visit(html);
  if (home || about) {
    const terms = zh ? ["电池", "电化学", "工作流"] : ["batteries", "electrochemistry", "workflows"];
    if (home) terms.push("Lu Zhang", zh ? "研究者确认" : "Researchers approve");
    check(intro.includes("SciencesLoop") && terms.every(t => intro.includes(t)), route + " missing project introduction");
    if (about) check(hasChannel, route + " missing SciencesLoop YouTube link");
  }
  pages.set(url, { route, lang, alternates, anchors, ids, bodyLinks });
}
check(pages.size > 0, "No generated pages");
for (const url of sitemap.keys()) check(pages.has(url), "Sitemap points outside generated pages: " + url);

const linked = new Set();
let pairs = 0;
for (const [url, { route, lang, alternates, anchors }] of pages) {
  const en = lang === "en" ? route : route.slice(3).replace(/^\/blog\/(.+)-zh\/$/, "/blog/$1/");
  const zh = "/zh" + en.replace(/^\/blog\/(.+)\/$/, "/blog/$1-zh/");
  const translated = pages.has(absolute(en)) && pages.has(absolute(zh));
  const expected = translated ? { en: absolute(en), "zh-CN": absolute(zh) } : {};
  if (translated && lang === "en") pairs++;
  for (const [kind, links] of [["HTML", alternates], ["sitemap", sitemap.get(url) ?? []]]) {
    const targets = new Map(links.map(link => [link.lang, link.url]));
    check(links.length === targets.size, route + " duplicate " + kind + " hreflang");
    if (kind === "HTML" && translated && targets.has("x-default")) {
      check(targets.get("x-default") === expected.en, route + " wrong x-default");
      targets.delete("x-default");
    }
    check(targets.size === Object.keys(expected).length && Object.entries(expected).every(([key, value]) =>
      targets.get(key) === value && pages.get(value)?.lang === key), route + " wrong " + kind + " translation set");
  }

  for (const { target, launcher } of anchors) {
    internalLinks++;
    const dest = target.origin + target.pathname;
    const page = pages.get(dest);
    if (page && dest !== url) linked.add(dest);
    const file = join(dir, decodeURIComponent(target.pathname.slice(base.length)));
    check(page || isFile(file) || isFile(join(file, "index.html")), route + " broken link " + target.href);
    // The Projects widget handles its launcher in place. Its fallback page still has to exist.
    if (page && target.hash && !launcher) {
      check(page.ids.has(decodeURIComponent(target.hash.slice(1))), route + " missing anchor " + target.href);
    }
  }
}
for (const url of pages.keys()) check(linked.has(url), url + " has no incoming link");

for (const prefix of ["", "/zh"]) {
  const workflow = absolute(prefix + "/workflow/electrochemistry/");
  const pilot = absolute(prefix + "/battery-ai/");
  const workbench = absolute(prefix + "/agent/battery-research/");
  const study = absolute(prefix + "/blog/2026-08-03-can-eis-improve-battery-early-warning" + (prefix ? "-zh/" : "/"));
  for (const [from, to] of [[workflow, pilot], [pilot, workflow]]) {
    for (const dest of [to, workbench, study]) {
      check(pages.get(from)?.bodyLinks.has(dest), from + " missing body link to " + dest);
    }
  }
}

if (errors.length) throw new Error("SEO checks failed\n" + errors.join("\n"));
console.log('SEO checks passed for ' + pages.size + ' pages, ' + pairs + ' language pairs, ' +
  descriptions.size + ' unique descriptions and ' + internalLinks + ' internal links.');
