const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const manifest = require("../extension/manifest.json");
const { saveNote, readMessage } = require("../host.cjs");

const url = "https://site.yummyani.me/catalog/item/test";
const title = "Тест";
const source = manifest.background.scripts.map(file =>
    fs.readFileSync(path.join(__dirname, "../extension", file), "utf8")
).join("\n");

function setup(directory) {
    const state = { href: url, links: [], writes: 0 };
    const browser = {
        action: {
            onClicked: { addListener: fn => state.click = () => fn({ id: 1, url: state.href }) },
            setBadgeText: ({ text }) => state.badge = text,
            setTitle: ({ title }) => state.message = title,
            setBadgeBackgroundColor: () => {}
        },
        scripting: {
            executeScript: async ({ func }) => [{ result: await func() }]
        },
        runtime: {
            onInstalled: { addListener: fn => state.installed = fn },
            getURL: name => "moz-extension://local/" + name,
            getManifest: () => manifest,
            sendNativeMessage: async (name, page) => {
                assert.equal(name, "anime_to_obsidian");
                if (page.action === "updateHelper") {
                    state.update = page;
                    return { helperVersion: page.version };
                }
                state.writes++;
                return { ...saveNote(page, directory), helperVersion: state.version };
            }
        }
    };
    const document = {
        querySelector(selector) {
            if (selector === 'h1[itemprop*="name"]' && !state.modern) return { textContent: title };
            if (selector === 'main [data-id] h1' && state.modern) return { textContent: state.modern };
            if (selector === 'div[id*="view-list-button"]' && !state.modern) return state.button;
            if (selector === 'main button[data-hotkey-id="viewingOrder"]' && state.modern) return state.button;
            return null;
        },
        querySelectorAll(selector) {
            assert.equal(selector, state.modern && state.button
                ? 'main button[data-hotkey-id="viewingOrder"] + * section ol > li a[href*="/catalog/item/"]'
                : 'div.view-list.bordered a[href*="/catalog/item/"]');
            return state.links;
        }
    };
    const fetch = async address => {
        assert.equal(address, "moz-extension://local/helper.json");
        return { json: async () => ({ version: manifest.version, macos: "a".repeat(64), windows: "b".repeat(64) }) };
    };
    vm.runInNewContext(source, { browser, location: state, document, fetch, setTimeout: fn => fn() });
    return state;
}

test("modern release order includes the current title and recap, preserving a legacy note", async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "anime-"));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const file = path.join(directory, "Моя Готика.md");
    const progress = 'Смотрю 7 серию\n<details><summary>1 сезон</summary>\n' +
        '<a href="https://old.yummyani.me/catalog/item/gosik">Ссыль</a>\n</details>';
    fs.writeFileSync(file, progress);
    const state = setup(directory);
    state.modern = "Готика: Рекап";
    const first = "https://ru.yummyani.me/catalog/item/gosik";
    const recap = "https://ru.yummyani.me/catalog/item/gotika-rekap";
    state.href = recap;
    state.button = { click: () => assert.fail("Already loaded") };
    state.links = [{ href: first, textContent: "Готика" }, { href: recap + "?x=1", textContent: state.modern }];
    await state.click();
    assert.equal(state.badge, "+1");
    const updated = fs.readFileSync(file, "utf8");
    assert.ok(updated.startsWith(progress));
    assert.ok(updated.includes("2 сезон; Готика: Рекап"));
    assert.ok(updated.includes('href="' + recap + '"'));
    state.href = first + "-2026-12-23#episodes";
    state.modern = "Готика";
    await state.click();
    assert.equal(state.badge, "OK");
    assert.equal(fs.readFileSync(file, "utf8"), updated);
    assert.deepEqual(fs.readdirSync(directory), ["Моя Готика.md"]);
});

test("modern single film is saved once, but a pending order never becomes a single film", async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "anime-"));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const state = setup(directory);
    state.href = "https://ru.yummyani.me/catalog/item/tvoe-imya";
    state.modern = "Твоё имя";
    state.button = { click() {} };
    await state.click();
    assert.equal(state.writes, 0);
    assert.match(state.message, /не загрузился/);
    state.button = null;
    await state.click();
    assert.equal(state.badge, "NEW");
    const text = fs.readFileSync(path.join(directory, "Твоё имя.md"), "utf8");
    assert.ok(text.includes("1 сезон; Твоё имя"));
    assert.ok(text.includes('href="' + state.href + '"'));
});

test("Firefox upgrade sends only the bundled version and checksums to the helper", async () => {
    const state = setup();
    await state.installed({ reason: "install" });
    assert.equal(state.update, undefined);
    await state.installed({ reason: "update" });
    assert.deepEqual({ ...state.update }, {
        action: "updateHelper", version: manifest.version, macos: "a".repeat(64), windows: "b".repeat(64)
    });
    assert.equal(state.writes, 0);
});

test("a missed upgrade retries after a successful save without delaying or duplicating it", async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "anime-"));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const state = setup(directory);
    state.version = "1.1.9";
    await state.click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.badge, "NEW");
    assert.equal(state.update.version, manifest.version);
    assert.equal(state.writes, 1);
});

test("single season, repeat click, update from another season and duplicate protection", async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "anime-"));
    try {
        const state = setup(directory);
        await state.click();
        assert.equal(state.badge, "NEW");
        const file = path.join(directory, title + ".md");
        const original = fs.readFileSync(file, "utf8").replace("Не смотрел", "Посмотрел") + "\nМой текст";
        fs.writeFileSync(file, original);
        await state.click();
        assert.equal(state.badge, "OK");
        assert.equal(fs.readFileSync(file, "utf8"), original);

        state.href = url + "-2";
        state.button = { click: () => state.links = [
            { href: url, textContent: title },
            { href: state.href, textContent: "Продолжение" }
        ] };
        await Promise.all([state.click(), state.click()]);
        assert.equal(state.badge, "+1");
        assert.equal(state.writes, 3);
        const updated = fs.readFileSync(file, "utf8");
        assert.ok(updated.startsWith(original));
        assert.ok(updated.includes("2 сезон; Продолжение"));
        await state.click();
        assert.equal(state.badge, "OK");
        assert.equal(fs.readFileSync(file, "utf8"), updated);
        assert.equal(fs.readdirSync(directory).length, 1);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test("wrong domain and timeout both stop before sending any data", async () => {
    const state = setup();
    state.href = "https://example.org/catalog/item/other";
    await state.click();
    assert.equal(state.badge, "!");
    state.href = url;
    state.button = { click: () => {} };
    await state.click();
    assert.equal(state.badge, "!");
    assert.ok(state.message.includes("не загрузился"));
    assert.equal(state.writes, 0);
});

test("reads fragmented native messages with a byte length header", async () => {
    const body = Buffer.from(JSON.stringify({ title }));
    const header = Buffer.alloc(4);
    header.writeUInt32LE(body.length);
    const message = await readMessage([header.subarray(0, 2), header.subarray(2), body.subarray(0, 1), body.subarray(1)]);
    assert.equal(message.title, title);
});
