const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const assert = require("node:assert/strict");
const manifest = require("../extension/manifest.json");

const { version, browser_specific_settings: { gecko } } = manifest;
const tag = "v" + version;
const project = "https://github.com/" + process.env.GITHUB_REPOSITORY;
const root = path.join(__dirname, "..");
process.chdir(root);
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(gecko.id, "anime-to-obsidian@serebriakovka.local");
assert.equal(gecko.update_url, project + "/releases/latest/download/updates.json");
if (process.env.GITHUB_REF_TYPE === "tag") assert.equal(process.env.GITHUB_REF_NAME, tag);

const dist = path.resolve("dist");
fs.mkdirSync(dist, { recursive: true });
const assets = ["host.cjs", "settings.cjs", "notes.cjs", "install.cjs", "extension/manifest.json", "extension/catalog.js", "README.md"];
for (const [platform, installer] of [["windows", "install.cmd"], ["macos", "install.command"]]) {
    const archive = path.join(dist, "anime-helper-" + platform + "-" + version + ".zip");
    fs.rmSync(archive, { force: true });
    execFileSync("zip", ["-X", archive, installer, ...assets]);
    execFileSync("unzip", ["-t", archive]);
}

const file = "anime-to-obsidian-" + version + ".xpi";
if (process.argv[2] === "--signed") {
    const candidates = fs.readdirSync("signed").filter(name => name.endsWith(".xpi"));
    assert.equal(candidates.length, 1);
    const input = path.join("signed", candidates[0]);
    const entries = execFileSync("unzip", ["-Z1", input], { encoding: "utf8" }).trim().split("\n");
    assert.ok(entries.includes("META-INF/mozilla.rsa") && entries.includes("META-INF/cose.sig"));
    const sources = fs.readdirSync("extension").filter(name => name !== ".amo-upload-uuid");
    assert.deepEqual(entries.filter(k => !k.startsWith("META-INF/")).sort(), sources.sort());
    for (const name of sources) {
        const bytes = execFileSync("unzip", ["-p", input, name]);
        if (name === "manifest.json") assert.deepEqual(JSON.parse(bytes.toString()), manifest);
        else assert.deepEqual(bytes, fs.readFileSync(path.join("extension", name)));
    }
    const hash = createHash("sha256").update(fs.readFileSync(input)).digest("hex");
    const update = {
        version,
        update_link: project + "/releases/download/" + tag + "/" + file,
        update_hash: "sha256:" + hash,
        applications: { gecko: { strict_min_version: gecko.strict_min_version } }
    };
    fs.copyFileSync(input, path.join(dist, file));
    const feed = { addons: { [gecko.id]: { updates: [update] } } };
    fs.writeFileSync(path.join(dist, "updates.json"), JSON.stringify(feed, null, 2) + "\n");
}
