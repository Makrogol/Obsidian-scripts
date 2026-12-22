const { catalogKey } = require("./extension/catalog.js");

function cleanTitle(value) {
    if (typeof value !== "string" || !value.trim() || value.length > 1000) {
        throw new Error("Не удалось прочитать название аниме.");
    }
    return value.replace(/[\s\x00-\x1f]+/g, " ").trim();
}

function fileName(title) {
    const base = title.replace(/[*"\\/<>:|?]/g, "").trim().replace(/^\.+|\.+$/g, "").trim();
    if (!base) throw new Error("Пустое имя файла.");
    const reserved = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i;
    return (reserved.test(base) ? "_" : "") + base + ".md";
}

function escapeHtml(text) {
    return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function seasonKeys(text) {
    const keys = new Set();
    for (const match of text.matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"']+)["']/gi)) {
        const key = catalogKey(match[1]);
        if (key) keys.add(key);
    }
    return keys;
}

function planUpdate(page, notes) {
    const title = cleanTitle(page.title);
    const current = catalogKey(page.url);
    if (!current || !Array.isArray(page.seasons) || !page.seasons.length) {
        throw new Error("Не удалось определить список сезонов YummyAnime.");
    }

    const seasons = new Map();
    for (const season of page.seasons) {
        const key = catalogKey(season.url);
        if (!key) throw new Error("Неизвестный адрес сезона. Файл не изменён.");
        if (!seasons.has(key)) {
            seasons.set(key, { title: cleanTitle(season.title), url: season.url.split(/[?#]/)[0] });
        }
    }

    let existing;
    let known = new Set();
    for (const note of notes) {
        const keys = seasonKeys(note.text);
        if (!keys.has(current) && ![...keys].some(key => seasons.has(key))) continue;
        if (existing) throw new Error("Найдено несколько заметок по этим ссылкам. Проверь дубли в папке Аниме.");
        existing = note;
        known = keys;
    }

    const name = existing?.name ?? fileName(title);
    if (!existing && notes.some(note => note.name.normalize() === name.normalize())) {
        throw new Error("Заметка с таким именем уже есть, но ссылки не совпали. Проверь её вручную.");
    }

    const text = existing?.text ?? "";
    const nl = text.includes("\r\n") ? "\r\n" : "\n";
    let number = 0;
    for (const match of text.matchAll(/<summary\b[^>]*>\s*(\d+)\s+сезон/gi)) {
        number = Math.max(number, Number(match[1]));
    }
    const blocks = [];
    for (const [key, season] of seasons) {
        if (known.has(key)) continue;
        blocks.push([
            "<details><summary>" + (++number) + " сезон; " + escapeHtml(season.title) + "</summary>",
            '<a href="' + escapeHtml(season.url) + '">Ссыль</a>',
            "</details>"
        ].join(nl));
    }
    if (!blocks.length) return { status: "exists", name, count: 0, suffix: "" };

    const prefix = existing ? (text.endsWith("\n") ? nl : nl + nl) : "Не смотрел" + nl;
    return {
        status: existing ? "updated" : "created",
        name,
        count: blocks.length,
        suffix: prefix + blocks.join(nl + nl) + nl
    };
}

module.exports = { planUpdate };
