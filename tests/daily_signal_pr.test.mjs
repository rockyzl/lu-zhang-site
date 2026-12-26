import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("../scripts/daily_signal_pr.mjs", import.meta.url));
const day = "2026-12-26";
const branch = `automation/daily-signal/${day}`;

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "daily-signal-pr-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const remote = path.join(root, "remote.git"), repo = path.join(root, "repo"), bin = path.join(root, "bin");
  mkdirSync(repo); mkdirSync(bin);
  const state = path.join(root, "pr-state.json"), audit = path.join(root, "gh.log");
  function git(cwd, ...args) {
    const r = spawnSync("git", args, { cwd, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  }
  git(root, "init", "--bare", "--initial-branch=main", remote);
  git(repo, "init", "--initial-branch=main");
  writeFileSync(path.join(repo, ".gitignore"), "dist/\n");
  writeFileSync(path.join(repo, "README.md"), "original\n");
  git(repo, "add", "."); git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "-m", "base");
  git(repo, "remote", "add", "origin", remote); git(repo, "push", "-u", "origin", "main");
  const original = git(repo, "rev-parse", "HEAD");
  writeFileSync(path.join(bin, "npm"), `#!/usr/bin/env bash
set -eu
case "$2" in
daily:signal)
  if [[ "\${MODE:-}" == noop ]]; then exit 0; fi
  mkdir -p src/blog draft-notes/daily-signal
  status=draft
  if [[ "\${MODE:-}" == published ]]; then status=published; fi
  printf -- '---\\ndate: "2026-12-26"\\nstatus: "%s"\\nfeatured: false\\n---\\nFixture\\n' "$status" > src/blog/2026-12-26-fixture.md
  echo sidecar > draft-notes/daily-signal/2026-12-26-fixture.md
  if [[ "\${MODE:-}" == extra ]]; then echo unwanted > unwanted.md; fi
  if [[ "\${MODE:-}" == modify ]]; then echo changed > README.md; fi
  ;;
content:guard) ;;
build)
  if [[ "\${MODE:-}" == failbuild ]]; then exit 1; fi
  if [[ "\${MODE:-}" == leaked ]]; then
    mkdir -p dist/blog/2026-12-26-fixture
    touch dist/blog/2026-12-26-fixture/index.html
  fi
  ;;
*) exit 99 ;;
esac
`, { mode: 0o755 });
  writeFileSync(path.join(bin, "gh"), `#!/usr/bin/env bash
set -eu
echo "$*" >> "$AUDIT"
case "$2" in
list) if [[ -f "$STATE" ]]; then cat "$STATE"; else echo '[]'; fi ;;
create)
  if [[ "\${MODE:-}" == failpr ]]; then exit 1; fi
  [[ "$*" == *"--draft --base main --head automation/daily-signal/2026-12-26"* ]]
  echo '[{"number":1,"state":"OPEN","isDraft":true,"url":"https://example.org/pull/1"}]' > "$STATE"
  ;;
*) exit 99 ;;
esac
`, { mode: 0o755 });
  const execute = (mode = "") => {
    // New GitHub runner starts from clean main every time.
    git(repo, "switch", "main");
    return spawnSync(process.execPath, [script, day], {
      cwd: repo, encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, AUDIT: audit, STATE: state, MODE: mode },
    });
  };
  const remoteHead = () => git(remote, "rev-parse", "refs/heads/main");
  const ref = () => spawnSync("git", ["rev-parse", "--verify", `refs/heads/${branch}`], {cwd:remote, encoding:"utf8"});
  return { execute, remoteHead, ref, original, state, audit, repo, remote, git };
}

test("creates only dated draft branch and draft PR; rerun and closed PR preserve review", t => {
  const f = fixture(t);
  const r = f.execute();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(f.remoteHead(), f.original);
  assert.equal(f.ref().status, 0);
  assert.deepEqual(f.git(f.remote, "diff", "--name-only", f.original, `refs/heads/${branch}`).split("\n"),
    ["draft-notes/daily-signal/2026-12-26-fixture.md", "src/blog/2026-12-26-fixture.md"]);
  const previous = f.ref().stdout;
  assert.equal(f.execute().status, 0);
  writeFileSync(f.state, '[{"state":"CLOSED","url":"https://example.org/pull/1"}]');
  assert.equal(f.execute().status, 0);
  assert.equal(f.ref().stdout, previous);
  assert.equal(readFileSync(f.audit,"utf8").match(/pr create/g).length, 1);
});

test("recovers previously pushed branch after PR API failure without rewriting", t => {
  const f = fixture(t);
  assert.equal(f.execute("failpr").status, 1);
  assert.equal(f.ref().status, 0);
  const previous = f.ref().stdout;
  assert.equal(f.execute().status, 0);
  assert.equal(f.ref().stdout, previous);
  assert.equal(f.remoteHead(), f.original);
  assert.equal(existsSync(f.state), true);
});

test("no changes means no branch and no PR", t => {
  const f = fixture(t);
  assert.equal(f.execute("noop").status, 0);
  assert.notEqual(f.ref().status, 0);
  assert.equal(existsSync(f.state), false);
});

for (const mode of ["published", "extra", "modify", "failbuild", "leaked"]) {
  test(`fails closed on ${mode}`, t => {
    const f = fixture(t);
    const result = f.execute(mode);
    assert.equal(result.status, 1, result.stdout);
    assert.notEqual(f.ref().status, 0);
    assert.equal(f.remoteHead(), f.original);
    assert.equal(existsSync(f.state), false);
  });
}
