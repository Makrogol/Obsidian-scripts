const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const manifest = require("../extension/manifest.json");
const { planUpdate } = require("../notes.cjs");

test("Firefox options load a path, show errors and save the user's correction", async () => {
    const folder = path.join(__dirname, "../extension");
    const html = fs.readFileSync(path.join(folder, manifest.options_ui.page), "utf8");
    assert.ok(html.includes('src="options.js"') && html.includes('id="vault"'));
    const calls = [];
    const elements = { "#vault": {}, "#helper": {}, button: {}, output: {}, form: {
        addEventListener(name, fn) { this[name] = fn; }
    } };
    const browser = { runtime: { async sendNativeMessage(app, message) {
        assert.equal(app, "anime_to_obsidian");
        calls.push(message.action);
        if (message.action === "getVault") return { vault: "/old", directory: "/old/Аниме" };
        if (message.vault !== "/new") return { error: "Неверный путь" };
        return { vault: message.vault, directory: message.vault + "/Аниме" };
    } } };
    const document = { querySelector: key => elements[key] };
    await vm.runInNewContext(fs.readFileSync(path.join(folder, "options.js"), "utf8"), { document, browser });
    assert.equal(elements["#vault"].value, "/old");
    assert.match(elements["#helper"].textContent, /вручную/);
    for (const value of ["bad", " /new "]) {
        elements["#vault"].value = value;
        elements.form.submit({ preventDefault() {} });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(elements.button.disabled, false);
        assert.ok(elements.output.textContent.includes(value === "bad" ? "Неверный путь" : "/new/Аниме"));
    }
    assert.deepEqual(calls, ["getVault", "setVault", "setVault"]);
});

test("Windows device names cannot become filenames", () => {
    const url = "https://site.yummyani.me/catalog/item/a";
    for (const title of ["NUL", "con.txt", "LPT1", "COM2"]) {
        const plan = planUpdate({ title, url, seasons: [{ title, url }] }, []);
        assert.equal(plan.name, "_" + title + ".md");
    }
});
