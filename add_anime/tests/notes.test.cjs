const test = require("node:test");
const assert = require("node:assert/strict");
const { planUpdate } = require("../notes.cjs");

const first = "https://old.yummyani.me/catalog/item/anime";
const second = "https://site.yummyani.me/catalog/item/anime-2";
const series = {
    title: "Тест: /2?",
    url: second,
    seasons: [
        { title: "Первый", url: first },
        { title: "Второй & <OVA>", url: second }
    ]
};
const progress = "Начал смотреть (2-3 серии)\r\n<details><summary>1 сезон</summary>\r\n" +
    '<a href="' + first + '">Ссыль</a>\r\nМой текст\r\n</details>\r\n- [x] 3';
const oldNote = { name: "Моя заметка.md", text: progress };

test("creates a note with safe name and escaped headings", () => {
    const plan = planUpdate(series, []);
    assert.equal(plan.status, "created");
    assert.equal(plan.name, "Тест 2.md");
    assert.ok(plan.suffix.startsWith("Не смотрел\n<details><summary>1 сезон; Первый"));
    assert.ok(plan.suffix.includes("2 сезон; Второй &amp; &lt;OVA&gt;"));
    assert.ok(plan.suffix.includes('href="' + second + '"'));
});

test("repeated click from another mirror or season is a no-op", () => {
    const plan = planUpdate(series, []);
    const alias = "https://old.yummy-ani.me/catalog/item/anime-2026-12-22/?from=search#x";
    const result = planUpdate({
        title: "Совсем другое название",
        url: alias,
        seasons: [{ title: "Первый", url: alias }]
    }, [{ name: plan.name, text: plan.suffix }]);
    assert.equal(result.status, "exists");
    assert.equal(result.suffix, "");
});

test("appends only new links, preserves renames, comments, checks and CRLF", () => {
    const plan = planUpdate({ ...series, seasons: [...series.seasons, series.seasons[1]] }, [oldNote]);
    assert.equal(plan.status, "updated");
    assert.equal(plan.name, oldNote.name);
    assert.equal(plan.count, 1);
    assert.ok(plan.suffix.startsWith("\r\n\r\n<details><summary>2 сезон;"));
    assert.ok(!plan.suffix.includes(first));
    const updated = { name: plan.name, text: oldNote.text + plan.suffix };
    assert.ok(updated.text.startsWith(progress));
    assert.equal(planUpdate(series, [updated]).status, "exists");
});

test("keeps numbers and missing old seasons when the site changes order", () => {
    const text = progress.replace("1 сезон", "6 сезон") + "\n" +
        '<details><summary>7 сезон; OVA</summary><a href="' + first + '-ova">Ссыль</a></details>';
    const plan = planUpdate({ ...series, seasons: [...series.seasons].reverse() }, [{ ...oldNote, text }]);
    assert.ok(plan.suffix.includes("8 сезон;"));
    assert.equal(plan.count, 1);
});

test("refuses ambiguous matches and unrelated notes with the same filename", () => {
    assert.throws(() => planUpdate(series, [oldNote, { ...oldNote, name: "Дубль.md" }]), /нескольк/i);
    assert.throws(() => planUpdate(series, [{ name: "Тест 2.md", text: "Другая запись" }]), /имя|именем/i);
});

test("rejects unsafe URLs, empty lists and invalid filenames", () => {
    for (const url of ["https://old.yummyani.me.evil.org/catalog/item/a", "https://ru.yummyani.me.evil.org/catalog/item/a",
        "https://ru.yummyani.me/catalog/collection/a", first + "/../test", "javascript:void(0)"]) {
        assert.throws(() => planUpdate({ ...series, url }, []));
        assert.throws(() => planUpdate({ ...series, seasons: [{ title: "A", url }] }, []));
    }
    assert.throws(() => planUpdate({ ...series, seasons: [] }, []));
    assert.throws(() => planUpdate({ ...series, title: "../" }, []));
});
