const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");

const candidatePaths = [
  "_includes/comment_list.html",
  "_includes/comment_section_ko.html",
  "db_schema/sgt_comment_permissions.sql",
  "db_schema/sgt_tables.sql",
  "static/css/comment.css",
  "static/js/comment.js",
  "tests/comment-client.test.js",
  "tests/emergency-comment-candidate.js",
  "tests/emergency-comment-postgrest.js",
  "tests/emergency-comment-regression.sh",
].sort();

function syntheticCommentJs(source) {
  const replaced = [];
  const script = source.replace(/const SUPABASE_(URL|KEY)\s*=\s*"[^"]*";/g,
    (_, name) => {
      replaced.push(name);
      return "const SUPABASE_" + name + ' = "synthetic-only";';
    });
  assert.deepEqual(replaced.sort(), ["KEY", "URL"]);
  return script;
}

function readCandidate() {
  const base = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const files = new Map(candidatePaths.map((path) => [path, fs.readFileSync(path)]));
  const bundle = createHash("sha256").update(base + "\0");
  const fileHashes = {};
  for (const [path, bytes] of files) {
    const hash = createHash("sha256").update(bytes).digest();
    fileHashes[path] = hash.toString("hex");
    bundle.update(path + "\0").update(hash);
  }
  const commentJs = syntheticCommentJs(files.get("static/js/comment.js").toString("utf8"));
  return { files, commentJs, manifest: {
    base,
    candidateSha256: bundle.digest("hex"),
    bundleAlgorithm: "SHA-256 of UTF-8 HEAD + NUL, then sorted path + NUL + binary SHA-256 for each input",
    fileSha256: fileHashes,
    commentJs: {
      sourceSha256: fileHashes["static/js/comment.js"],
      syntheticSha256: createHash("sha256").update(commentJs).digest("hex"),
      transform: "Replace only SUPABASE_URL and SUPABASE_KEY declarations with synthetic-only constants",
    },
  } };
}

if (require.main === module) {
  const { manifest } = readCandidate();
  console.log(process.argv[2] === "--hash" ? manifest.candidateSha256 : JSON.stringify(manifest, null, 2));
}

module.exports = { readCandidate, syntheticCommentJs };
