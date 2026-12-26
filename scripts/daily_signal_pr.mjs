// Run from a clean checkout of main. Normal operation never pushes main,
// changes existing posts, force-pushes a branch, or merges a PR.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import process from "node:process";

function command(bin, args, allowed = [0]) {
  const result = spawnSync(bin, args, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (!allowed.includes(result.status)) {
    throw new Error(`${bin} ${args.join(" ")} failed (${result.status}): ${result.stderr || result.stdout}`);
  }
  return result;
}
const git = (...args) => command("git", args).stdout;
function run(bin, args) {
  const result = command(bin, args);
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
}
const date = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "") ||
    Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
  throw new Error("Expected a YYYY-MM-DD date");
}
const branch = `automation/daily-signal/${date}`;
const branchRef = `refs/heads/${branch}`;

function checkFiles(files) {
  // New files only, exactly one draft + its matching sidecar.
  const postPattern = new RegExp(`^src/blog/${date}-[a-z0-9-]+\\.md$`);
  const post = files.find((file) => postPattern.test(file));
  if (files.length !== 2 || !post ||
      !files.includes(post.replace("src/blog/", "draft-notes/daily-signal/"))) {
    throw new Error("Refusing to commit anything except one new daily draft and matching sidecar");
  }
  const text = readFileSync(post, "utf8");
  const frontmatter = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
  if (!frontmatter) throw new Error("Missing draft frontmatter");
  for (const [key, expected] of [
    ["status", /^status:\s*(?:"draft"|'draft'|draft)\s*$/],
    ["featured", /^featured:\s*false\s*$/],
    ["date", new RegExp(`^date:\\s*(?:"${date}"|'${date}'|${date})\\s*$`)],
  ]) {
    const lines = frontmatter.split(/\r?\n/).filter((line) => new RegExp(`^${key}\\s*:`).test(line));
    if (lines.length !== 1 || !expected.test(lines[0])) {
      throw new Error(`Unsafe or missing draft ${key}`);
    }
  }
  return post;
}

function validateCommitted(base, head) {
  const parts = git("diff", "--no-renames", "--name-status", "-z", base, head).split("\0").filter(Boolean);
  const files = [];
  for (let i = 0; i < parts.length; i += 2) {
    if (parts[i] !== "A") throw new Error("Draft branch modifies an existing file; refusing");
    files.push(parts[i + 1]);
  }
  return checkFiles(files);
}

function checkBuild(post) {
  run("npm", ["run", "content:guard"]);
  run("npm", ["run", "build"]);
  // Neither locale may have a generated static article route.
  const slug = post.split("/").at(-1).replace(/\.md$/, "");
  for (const locale of ["", "zh/"]) {
    if (existsSync(`dist/${locale}blog/${slug}/index.html`) || existsSync(`dist/${locale}blog/${slug}.html`)) {
      throw new Error("Draft appeared in production build");
    }
  }
}

function existingPrs() {
  return JSON.parse(command("gh", ["pr", "list", "--state", "all", "--base", "main",
    "--head", branch, "--json", "number,state,isDraft,url"]).stdout);
}

async function main() {
  if (git("status", "--porcelain", "--untracked-files=all").trim()) {
    throw new Error("Expected clean checkout");
  }
  const base = git("rev-parse", "HEAD").trim();
  if (base !== git("rev-parse", "refs/remotes/origin/main").trim()) {
    throw new Error("Expected checkout of origin/main");
  }
  const prs = existingPrs();
  if (prs.length) {
    console.log("Daily PR already exists; preserving reviewer decision:", prs.map((pr) => pr.url).join(", "));
    return;
  }
  const found = command("git", ["ls-remote", "--exit-code", "--heads", "origin", branchRef], [0, 2]);
  if (found.status === 0) {
    // A prior attempt may have pushed the branch then failed to open a PR.
    // Recover it without replacing any edits; refuse unexpected contents.
    git("fetch", "origin", branchRef);
    git("checkout", "--detach", "FETCH_HEAD");
    const mergeBase = git("merge-base", base, "HEAD").trim();
    const post = validateCommitted(mergeBase, "HEAD");
    checkBuild(post);
    if (git("status", "--porcelain", "--untracked-files=all").trim()) {
      throw new Error("Recovery build changed tracked files");
    }
  } else {
    run("npm", ["run", "daily:signal", "--", "--date", date]);
    const entries = git("status", "--porcelain=v1", "-z", "--untracked-files=all").split("\0").filter(Boolean);
    if (!entries.length) {
      console.log("No daily draft changes; no branch or PR created.");
      return;
    }
    if (entries.some((entry) => !entry.startsWith("?? "))) {
      throw new Error("Generator modified an existing file; refusing");
    }
    const files = entries.map((entry) => entry.slice(3));
    const post = checkFiles(files);
    checkBuild(post);
    // Recheck after build; do not stage unrelated changes.
    const after = git("status", "--porcelain=v1", "-z", "--untracked-files=all").split("\0").filter(Boolean);
    if (JSON.stringify(after) !== JSON.stringify(entries)) throw new Error("Build changed unexpected files");
    checkFiles(files);
    git("switch", "-c", branch);
    git("add", "--", ...files);
    git("-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
      "commit", "-m", `Add daily signal draft for ${date}`);
    validateCommitted(base, "HEAD");
    run("git", ["push", "origin", `HEAD:${branchRef}`]);
  }
  // Check again before creating; if it exists, never reopen or update it.
  if (existingPrs().length) return;
  run("gh", ["pr", "create", "--draft", "--base", "main", "--head", branch,
    "--title", `Daily AI signal draft — ${date}`,
    "--body", "Automated candidate for human review only. Draft and matching sidecar passed the public content guard and site build. Review evidence and claims before any publication. No automatic merge or publication."]);
}

main().catch((error) => {
  console.error(error.message);
  console.error("If PR creation failed, verify repository Actions permission to create pull requests; rerun to recover an existing branch. Never bypass main protection.");
  process.exitCode = 1;
});
