function catalogKey(url) {
    if (typeof url !== "string") return null;
    const match = /^https:\/\/(?:old\.yummy-?ani|(?:site|ru)\.yummyani)\.me\/catalog\/item\/([^/?#\s"'<>\\]+)\/?(?:[?#].*)?$/i.exec(url);
    if (!match) return null;

    try {
        const slug = decodeURIComponent(match[1]).normalize("NFC").replace(/-20\d\d-\d\d-\d\d$/, "");
        if (!slug || /^\.+$/.test(slug) || /[/\\\x00-\x1f]/.test(slug)) return null;
        return slug;
    } catch {
        return null;
    }
}

if (typeof module !== "undefined") module.exports = { catalogKey };
