const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { appDir } = require("./settings.cjs");
const manifest = require("./extension/manifest.json");

if (!["win32", "darwin"].includes(process.platform) || parseInt(process.versions.node) < 22) {
    throw new Error("Установи Node.js 22 или новее на macOS или Windows.");
}

const win = process.platform === "win32";
const name = "anime_to_obsidian";
const runner = path.join(appDir, win ? "run.bat" : "run");
const registry = "HKCU\\Software\\Mozilla\\NativeMessagingHosts\\" + name;
const directory = win ? appDir : path.join(appDir, "..", "Mozilla", "NativeMessagingHosts");
const target = path.join(directory, name + ".json");
const host = {
    name,
    description: "Anime to Obsidian",
    path: runner,
    type: "stdio",
    allowed_extensions: [manifest.browser_specific_settings.gecko.id]
};

if (fs.existsSync(target)) {
    const previous = JSON.parse(fs.readFileSync(target, "utf8"));
    if (previous.name !== name || !previous.allowed_extensions?.includes(host.allowed_extensions[0])) {
        throw new Error("Обнаружена чужая регистрация помощника. Проверь " + target);
    }
}

fs.mkdirSync(path.join(appDir, "extension"), { recursive: true });
for (const file of ["host.cjs", "settings.cjs", "notes.cjs", "extension/catalog.js"]) {
    fs.copyFileSync(path.join(__dirname, file), path.join(appDir, file));
}

if (win) {
    const node = process.execPath.replaceAll("%", "%%");
    fs.writeFileSync(runner, '@echo off\r\nsetlocal DisableDelayedExpansion\r\nchcp 65001 >nul\r\n"' +
        node + '" "%~dp0host.cjs"\r\n');
} else {
    const node = ["/opt/homebrew/bin/node", "/usr/local/bin/node"].find(file =>
        fs.existsSync(file) && fs.realpathSync(file) === process.execPath
    ) || process.execPath;
    const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
    fs.writeFileSync(runner, "#!/bin/sh\nexec " + quote(node) + " " +
        quote(path.join(appDir, "host.cjs")) + "\n", { mode: 0o700 });
}
fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(target, JSON.stringify(host, null, 2) + "\n");
if (win) {
    execFileSync(path.join(process.env.SystemRoot, "System32", "reg.exe"),
        ["add", registry, "/ve", "/t", "REG_SZ", "/d", target, "/f"]);
}
console.log("Помощник " + manifest.version + " установлен. В настройках Anime to Obsidian укажи хранилище.");
