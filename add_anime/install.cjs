const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { appDir } = require("./settings.cjs");
const { newer } = require("./updater.cjs");
const manifest = require("./extension/manifest.json");

const win = process.platform === "win32";
if (!["win32", "darwin"].includes(process.platform) || !["x64", "arm64"].includes(process.arch)) {
    throw new Error("Поддерживаются Windows и macOS на x64 и ARM64.");
}

const name = "anime_to_obsidian";
const id = manifest.browser_specific_settings.gecko.id;
const registry = "HKCU\\Software\\Mozilla\\NativeMessagingHosts\\" + name;
const directory = win ? appDir : path.join(appDir, "..", "Mozilla", "NativeMessagingHosts");
const target = path.join(directory, name + ".json");
const versions = path.join(appDir, "versions");
const executable = win ? "node.exe" : "node";
const runtime = path.join(__dirname, "runtime", process.arch);
const readRegistration = () => fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
const before = readRegistration();
const previous = before === null ? null : JSON.parse(before);
if (previous && (previous.name !== name || !previous.allowed_extensions?.includes(id))) {
    throw new Error("Обнаружена чужая регистрация помощника. Проверь " + target);
}
const oldFolder = previous && path.dirname(previous.path);
if (oldFolder && path.dirname(oldFolder) === versions) {
    const current = path.basename(oldFolder).split("-")[0];
    if (newer(current, manifest.version)) throw new Error("Уже установлена более новая версия помощника.");
}

fs.mkdirSync(versions, { recursive: true });
fs.mkdirSync(directory, { recursive: true });
const folder = fs.mkdtempSync(path.join(versions, manifest.version + "-"));
const runner = path.join(folder, win ? "run.bat" : "run");
const temp = target + "." + process.pid;
try {
    fs.mkdirSync(path.join(folder, "extension"));
    for (const file of ["host.cjs", "settings.cjs", "notes.cjs", "updater.cjs", "extension/catalog.js", "extension/manifest.json"]) {
        fs.copyFileSync(path.join(__dirname, file), path.join(folder, file));
    }
    for (const file of [executable, "LICENSE"]) {
        fs.copyFileSync(path.join(runtime, file), path.join(folder, file));
    }
    if (win) {
        fs.writeFileSync(runner, '@echo off\r\nsetlocal DisableDelayedExpansion\r\n"%~dp0node.exe" "%~dp0host.cjs"\r\n');
    } else {
        fs.chmodSync(path.join(folder, executable), 0o755);
        fs.writeFileSync(runner, '#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nexec ./node ./host.cjs\n', { mode: 0o700 });
    }
    execFileSync(path.join(folder, executable), ["-e", "require('./host.cjs')"],
        { cwd: folder, timeout: 15000, windowsHide: true });
    const registration = { name, description: "Anime to Obsidian", path: runner,
        type: "stdio", allowed_extensions: [id] };
    fs.writeFileSync(temp, JSON.stringify(registration, null, 2) + "\n", { flag: "wx" });
    if (before !== readRegistration()) throw new Error("Регистрация изменилась во время установки.");
    if (win) {
        execFileSync(path.join(process.env.SystemRoot, "System32", "reg.exe"),
            ["add", registry, "/ve", "/t", "REG_SZ", "/d", target, "/f"], { windowsHide: true });
    }
    fs.renameSync(temp, target);
} catch (error) {
    fs.rmSync(temp, { force: true });
    fs.rmSync(folder, { recursive: true, force: true });
    throw error;
}

for (const entry of fs.readdirSync(versions, { withFileTypes: true })) {
    const obsolete = path.join(versions, entry.name);
    if (entry.isDirectory() && /^\d+\.\d+\.\d+-[a-zA-Z0-9]{6}$/.test(entry.name) &&
        obsolete !== folder && obsolete !== oldFolder && fs.existsSync(path.join(obsolete, "updater.cjs"))) {
        try {
            fs.rmSync(obsolete, { recursive: true, force: true });
        } catch {
            console.warn("Предыдущая копия помощника ещё используется.");
        }
    }
}
console.log("Помощник " + manifest.version + " установлен. В настройках Anime to Obsidian укажи хранилище.");
