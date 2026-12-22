const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const { version, browser_specific_settings: { gecko } } = require("../extension/manifest.json");
const origin = "https://addons.mozilla.org";

async function request(url) {
    if (new URL(url).origin !== origin) throw new Error("Unexpected Mozilla API origin");
    const token = jwt.sign({}, process.env.WEB_EXT_API_SECRET, {
        issuer: process.env.WEB_EXT_API_KEY, jwtid: randomUUID(), expiresIn: 60, algorithm: "HS256"
    });
    return fetch(url, { headers: { Authorization: "JWT " + token }, signal: AbortSignal.timeout(60000) });
}

async function main() {
    const endpoint = origin + "/api/v5/addons/addon/" + encodeURIComponent(gecko.id) + "/versions/" + version + "/";
    const result = await request(endpoint);
    if (result.status === 404) {
        const tool = path.join(process.env.RUNNER_TEMP, "amo/node_modules/.bin/web-ext");
        execFileSync(tool, ["sign", "--channel", "unlisted", "--source-dir", "extension",
            "--artifacts-dir", "signed", "--approval-timeout", "10800000"], { stdio: "inherit" });
        return;
    }
    if (!result.ok) throw new Error("Mozilla version lookup failed: " + result.status);
    const record = await result.json();
    if (record.channel !== "unlisted" || record.version !== version || record.is_disabled ||
        record.file?.status !== "public") {
        throw new Error("Version exists but is not approved for self-distribution. Check Mozilla before retrying.");
    }
    const download = await request(record.file.url);
    if (!download.ok) throw new Error("Mozilla download failed: " + download.status);
    fs.mkdirSync("signed", { recursive: true });
    fs.writeFileSync("signed/approved.xpi", Buffer.from(await download.arrayBuffer()));
    console.log("Downloaded previously approved unlisted version " + version);
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
