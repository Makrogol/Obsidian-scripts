const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const home = os.homedir();
const base = process.platform === "win32"
    ? process.env.LOCALAPPDATA || path.join(home, "AppData", "Local")
    : path.join(home, "Library", "Application Support");
const appDir = path.join(base, "Anime to Obsidian");
const config = path.join(appDir, "settings.json");

function settings(vault) {
    if (typeof vault !== "string" || !path.isAbsolute(vault) ||
        (process.platform === "win32" && !/^[a-z]:[\\/]/i.test(vault))) {
        throw new Error("Укажи полный путь к локальному хранилищу.");
    }
    vault = path.normalize(vault);
    return { vault, directory: path.join(vault, "Аниме") };
}

function getVault() {
    const vault = fs.existsSync(config)
        ? JSON.parse(fs.readFileSync(config, "utf8")).vault
        : path.join(home, "Documents", "Obsidian");
    return settings(vault);
}

function setVault(value) {
    const result = settings(value);
    if (!fs.existsSync(result.vault) || !fs.statSync(result.vault).isDirectory()) {
        throw new Error("Папка хранилища не найдена. Проверь путь.");
    }
    if (!fs.existsSync(result.directory)) fs.mkdirSync(result.directory);
    if (!fs.lstatSync(result.directory).isDirectory()) {
        throw new Error("«Аниме» должна быть обычной папкой внутри хранилища.");
    }
    fs.accessSync(result.directory, fs.constants.R_OK | fs.constants.W_OK);
    fs.mkdirSync(appDir, { recursive: true });
    const temp = config + "." + process.pid;
    fs.writeFileSync(temp, JSON.stringify({ vault: result.vault }), { mode: 0o600 });
    fs.renameSync(temp, config);
    return result;
}

module.exports = { appDir, getVault, setVault };
