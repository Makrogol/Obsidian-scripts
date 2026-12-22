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
            sendNativeMessage: async (name, page) => {
                assert.equal(name, "anime_to_obsidian");
                state.writes++;
                return saveNote(page, directory);
            }
        }
    };
    const document = {
        querySelector(selector) {
            if (selector === 'h1[itemprop*="name"]') return { textContent: title };
            if (selector === 'div[id*="view-list-button"]') return state.button;
            return null;
        },
        querySelectorAll(selector) {
            assert.equal(selector, 'div.view-list.bordered a[href*="/catalog/item/"]');
            return state.links;
        }
    };
    vm.runInNewContext(source, { browser, location: state, document, setTimeout: fn => fn() });
    return state;
}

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
