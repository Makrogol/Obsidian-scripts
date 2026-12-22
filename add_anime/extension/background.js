const busy = new Set();
let pending = Promise.resolve();
let nextRetry = 0;

async function tryUpdate() {
    if (Date.now() < nextRetry) return;
    nextRetry = Date.now() + 15 * 60 * 1000;
    try {
        await updateHelper();
    } catch (error) {
        console.warn(error.message);
    }
}

browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === "update") return tryUpdate();
});

async function showStatus(tabId, text, color, title) {
    await Promise.all([
        browser.action.setBadgeBackgroundColor({ tabId, color }),
        browser.action.setBadgeText({ tabId, text }),
        browser.action.setTitle({ tabId, title })
    ]);
}

async function save(page) {
    const { title, url, seasons } = page;
    const request = pending.then(() => browser.runtime.sendNativeMessage("anime_to_obsidian", { title, url, seasons }));
    pending = request.catch(() => {});
    try {
        return await request;
    } catch (error) {
        console.error(error);
        throw new Error("Не удалось запустить помощник. Проверь установку в настройках расширения.");
    }
}

browser.action.onClicked.addListener(async tab => {
    const tabId = tab.id;
    if (busy.has(tabId)) return;
    busy.add(tabId);
    try {
        if (!catalogKey(tab.url)) throw new Error("Открой карточку аниме на YummyAnime.");
        await showStatus(tabId, "…", "#6554b3", "Проверяю заметки…");
        const [injection] = await browser.scripting.executeScript({ target: { tabId }, func: readAnime });
        const page = injection?.result;
        if (page?.error) throw new Error(page.error);
        if (!page || catalogKey(page.url) !== catalogKey(tab.url)) {
            throw new Error("Не удалось прочитать карточку. Повтори попытку.");
        }
        const result = await save(page);
        if (needsUpdate(result.helperVersion)) tryUpdate();
        if (result.error) throw new Error(result.error);
        if (result.status === "created") {
            await showStatus(tabId, "NEW", "#08774d", "Создана заметка «" + result.name + "»");
        } else if (result.status === "exists") {
            await showStatus(tabId, "OK", "#235cad", "Уже в Obsidian. Новых сезонов нет. " + result.name);
        } else if (result.status === "updated") {
            await showStatus(tabId, "+" + result.count, "#08774d", result.name + " — добавлено сезонов: " + result.count);
        } else {
            throw new Error("Неизвестный ответ помощника.");
        }
    } catch (error) {
        await showStatus(tabId, "!", "#b52033", error.message);
    } finally {
        busy.delete(tabId);
    }
});
