const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { pipeline } = require("node:stream/promises");
const { appDir } = require("./settings.cjs");
const { version } = require("./extension/manifest.json");

function newer(next, current) {
    if (typeof next !== "string" || !/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){2}$/.test(next)) {
        throw new Error("Некорректная версия помощника.");
    }
    const a = next.split(".").map(Number);
    const b = current.split(".").map(Number);
    return (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0;
}

async function download(url, file, digest) {
    if (typeof digest !== "string" || !/^[a-f0-9]{64}$/.test(digest)) throw new Error("Нет контрольной суммы.");
    const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok || !response.body || !response.url.startsWith("https://")) {
        throw new Error("Не удалось скачать обновление помощника.");
    }
    const hash = createHash("sha256");
    let size = 0;
    await pipeline(response.body, async function* (stream) {
        for await (const chunk of stream) {
            size += chunk.length;
            if (size > 128 * 1024 * 1024) throw new Error("Слишком большой архив помощника.");
            hash.update(chunk);
            yield chunk;
        }
    }, fs.createWriteStream(file, { flags: "wx" }));
    if (hash.digest("hex") !== digest) throw new Error("Контрольная сумма помощника не совпала.");
}

async function updateHelper(release) {
    if (!newer(release.version, version)) return version;
    const win = process.platform === "win32";
    const platform = win ? "windows" : "macos";
    const tag = release.version;
    const url = "https://github.com/Makrogol/Obsidian-scripts/releases/download/v" + tag +
        "/anime-helper-" + platform + "-" + tag + ".zip";
    const stage = fs.mkdtempSync(path.join(appDir, "update-"));
    try {
        const archive = path.join(stage, "helper.zip");
        await download(url, archive, release[platform]);
        const tar = win ? path.join(process.env.SystemRoot, "System32", "tar.exe") : "/usr/bin/tar";
        execFileSync(tar, ["-xf", "helper.zip"], { cwd: stage, timeout: 60000, windowsHide: true });
        const info = JSON.parse(fs.readFileSync(path.join(stage, "extension/manifest.json"), "utf8"));
        if (info.version !== tag) throw new Error("Неверная версия в архиве помощника.");
        const runtime = path.join(stage, "runtime", process.arch, win ? "node.exe" : "node");
        execFileSync(runtime, [path.join(stage, "install.cjs")],
            { cwd: stage, timeout: 60000, windowsHide: true, stdio: "pipe" });
        return tag;
    } finally {
        fs.rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
    }
}

module.exports = { newer, updateHelper };
