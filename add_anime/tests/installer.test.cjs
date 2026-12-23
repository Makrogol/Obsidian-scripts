const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const manifest = require("../extension/manifest.json");

const win = process.platform === "win32";
const platform = win ? "windows" : "macos";
const filename = "anime-helper-" + platform + "-" + manifest.version + ".zip";
const archive = path.join(__dirname, "..", "dist", filename);

test("the packaged host installs without Node on PATH, updates and preserves the vault", {
    skip: !["darwin", "win32"].includes(process.platform) ||
        (process.env.GITHUB_ACTIONS !== "true" && (win || !fs.existsSync(archive)))
}, t => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "Anime CI "));
    t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 }));
    const vault = path.join(home, "Мои заметки");
    fs.mkdirSync(vault);
    const env = { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: path.join(home, "Local") };
    for (const key of Object.keys(env)) if (key.toLowerCase() === "path") delete env[key];
    env.PATH = win ? path.join(env.SystemRoot, "System32") : "/usr/bin:/bin";
    const cwd = path.join(home, "Setup & files");
    fs.mkdirSync(cwd);
    const options = { cwd, env, timeout: 60000, stdio: "pipe" };
    execFileSync(win ? "tar.exe" : "/usr/bin/tar", ["-xf", archive], options);
    const manifestFile = path.join(cwd, "extension", "manifest.json");
    fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, version: "1.1.9" }));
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
    const registered = () => JSON.parse(fs.readFileSync(registration, "utf8"));
    const host = registered();
    assert.deepEqual(host.allowed_extensions, [manifest.browser_specific_settings.gecko.id]);
    assert.equal(host.name, "anime_to_obsidian");
    const send = message => {
        const host = registered();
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
    assert.equal(send({ action: "getVault" }).helperVersion, "1.1.9");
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
    const helper = path.join(path.dirname(registered().path), "updater.cjs");
    const checksum = createHash("sha256").update(fs.readFileSync(archive)).digest("hex");
    const update = digest => execFileSync(process.execPath, ["-e", `
        const fs = require("node:fs");
        global.fetch = async url => {
            if (url !== process.env.EXPECTED_URL) throw new Error("Unexpected URL");
            return { ok: true, url, body: fs.createReadStream(process.env.ARCHIVE) };
        };
        require(process.env.HELPER).updateHelper(JSON.parse(process.env.RELEASE)).then(console.log);
    `], { ...options, env: { ...env, ARCHIVE: archive, HELPER: helper,
        EXPECTED_URL: "https://github.com/Makrogol/Obsidian-scripts/releases/download/v" + manifest.version + "/" + filename,
        RELEASE: JSON.stringify({ version: manifest.version, [platform]: digest }) } });
    const before = registered().path;
    assert.throws(() => update("0".repeat(64)), error => error.stderr.toString().includes("Контрольная сумма"));
    assert.equal(registered().path, before);
    assert.equal(send({ action: "getVault" }).vault, vault);
    assert.equal(update(checksum).toString().trim(), manifest.version);
    assert.notEqual(registered().path, before);
    assert.equal(send({ action: "getVault" }).helperVersion, manifest.version);
    assert.equal(send({ action: "getVault" }).vault, vault);
    assert.equal(send({ action: "updateHelper", version: "1.1.9" }).helperVersion, manifest.version);
    assert.throws(install);
    assert.equal(send({ action: "getVault" }).helperVersion, manifest.version);
    page.url = "https://ru.yummyani.me/catalog/item/test";
    page.seasons[0].url = page.url;
    page.seasons.push({ title: "Второй", url: page.url + "-2" });
    assert.equal(send(page).status, "updated");
    assert.equal(send(page).status, "exists");
    const updated = fs.readFileSync(note, "utf8");
    assert.ok(updated.startsWith(original));
    assert.ok(updated.includes('href="' + page.url + '-2"'));
    assert.deepEqual(fs.readdirSync(path.dirname(note)), ["Тест.md"]);
});
