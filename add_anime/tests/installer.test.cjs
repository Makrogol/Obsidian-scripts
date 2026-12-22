const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const manifest = require("../extension/manifest.json");

const win = process.platform === "win32";

test("the installed host handles Firefox messages, vault changes and reinstalls", {
    skip: process.env.GITHUB_ACTIONS !== "true" || !["darwin", "win32"].includes(process.platform)
}, () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "Anime CI "));
    const vault = path.join(home, "Мои заметки");
    fs.mkdirSync(vault);
    const env = { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: path.join(home, "Local") };
    const cwd = path.join(__dirname, "..");
    const options = { cwd, env, timeout: 15000 };
    const install = () => win
        ? execFileSync("cmd.exe", ["/d", "/c", "install.cmd"], options)
        : execFileSync("./install.command", [], options);
    install();
    const registry = "HKCU\\Software\\Mozilla\\NativeMessagingHosts\\anime_to_obsidian";
    const registration = win
        ? path.join(env.LOCALAPPDATA, "Anime to Obsidian", "anime_to_obsidian.json")
        : path.join(home, "Library/Application Support/Mozilla/NativeMessagingHosts/anime_to_obsidian.json");
    if (win) {
        const query = execFileSync("reg.exe", ["query", registry, "/ve"], options);
        assert.ok(query.toString().includes(registration));
    }
    const host = JSON.parse(fs.readFileSync(registration, "utf8"));
    assert.deepEqual(host.allowed_extensions, [manifest.browser_specific_settings.gecko.id]);
    assert.equal(host.name, "anime_to_obsidian");
    const send = message => {
        const body = Buffer.from(JSON.stringify(message));
        const header = Buffer.alloc(4);
        header.writeUInt32LE(body.length);
        const opts = { ...options, cwd: home, input: Buffer.concat([header, body]) };
        const args = [registration, host.allowed_extensions[0]];
        const output = win
            ? execFileSync("cmd.exe", ["/d", "/s", "/c", '""' + host.path + '" "' + registration + '" "' + args[1] + '""'],
                { ...opts, windowsVerbatimArguments: true })
            : execFileSync(host.path, args, opts);
        assert.equal(output.readUInt32LE(), output.length - 4);
        return JSON.parse(output.subarray(4).toString());
    };
    assert.equal(send({ action: "getVault" }).vault, path.join(home, "Documents", "Obsidian"));
    assert.equal(send({ action: "setVault", vault }).vault, vault);
    assert.ok(send({ action: "setVault", vault: "../oops" }).error);
    assert.ok(send({ action: "setVault", vault: path.join(home, "missing") }).error);
    install();
    assert.equal(send({ action: "getVault" }).vault, vault);
    const url = "https://site.yummyani.me/catalog/item/test";
    const page = { title: "Тест", url, seasons: [{ title: "Первый", url }] };
    assert.equal(send(page).status, "created");
    const note = path.join(vault, "Аниме", "Тест.md");
    const original = fs.readFileSync(note, "utf8").replace("Не смотрел", "Посмотрел");
    fs.writeFileSync(note, original);
    page.seasons.push({ title: "Второй", url: url + "-2" });
    assert.equal(send(page).status, "updated");
    assert.equal(send(page).status, "exists");
    assert.ok(fs.readFileSync(note, "utf8").startsWith(original));
    assert.deepEqual(fs.readdirSync(path.dirname(note)), ["Тест.md"]);
});
