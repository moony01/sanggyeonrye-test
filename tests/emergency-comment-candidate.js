const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");

const candidatePaths = [
  "index.html",
  ...["en","ja","zh","vi","id"].map(lang => lang + "/index.html"),
  "_includes/result-area.html",
  "_includes/comment_list.html",
  "_includes/comment_login.html",
  "_includes/comment_section.html",
  ...["ko","en","ja","zh","vi","id"].map(lang => "_includes/comment_section_" + lang + ".html"),
  "_layouts/default.html",
  "pwabuilder-sw.js",
  "static/js/app.js",
  "db_schema/sgt_member_comments.sql",
  "tests/sgt-auth.fixture.sql",
  "tests/sgt-before48.sql",
  "tests/sgt-member-db.js",
  "db_schema/sgt_comment_permissions.sql",
  "db_schema/sgt_tables.sql",
  "static/css/comment.css",
  "static/css/common.css",
  "static/js/comment.js",
  "tests/comment-client.test.js",
  "tests/emergency-comment-candidate.js",
  "tests/emergency-comment-postgrest.js",
  "tests/emergency-comment-regression.sh",
].sort();

function syntheticCommentJs(source) {
  assert.ok(!/SUPABASE_(URL|KEY)|supabase\.co|createClient\(/i.test(source), "direct database access is not allowed");
  return source;
}

function readCandidate() {
  // A source archive has no .git directory. Never override a checkout's HEAD.
  const base = fs.existsSync(".git")
    ? execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim()
    : process.env.SGT_EXPORTED_BASE;
  assert.match(base || "", /^[0-9a-f]{40}$/, "source exports require SGT_EXPORTED_BASE");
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
    bundleAlgorithm: "SHA-256 of UTF-8 base commit + NUL, then sorted path + NUL + binary SHA-256 for each input",
    fileSha256: fileHashes,
    commentJs: {
      sourceSha256: fileHashes["static/js/comment.js"],
      syntheticSha256: createHash("sha256").update(commentJs).digest("hex"),
      transform: "Unmodified client; only the common auth module is supplied by the preview",
    },
  } };
}

if (require.main === module) {
  const { manifest } = readCandidate();
  console.log(process.argv[2] === "--hash" ? manifest.candidateSha256 : JSON.stringify(manifest, null, 2));
}

module.exports = { readCandidate, syntheticCommentJs };
