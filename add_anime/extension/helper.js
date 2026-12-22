let updateRequest;

function updateHelper() {
    if (!updateRequest) {
        updateRequest = (async () => {
            const response = await fetch(browser.runtime.getURL("helper.json"));
            const { windows, macos, version } = await response.json();
            if (version !== browser.runtime.getManifest().version) throw new Error("Неверная версия обновления.");
            const result = await browser.runtime.sendNativeMessage("anime_to_obsidian",
                { action: "updateHelper", version, windows, macos });
            if (result.error || !result.helperVersion) throw new Error("Не удалось обновить помощник.");
            return result.helperVersion;
        })().finally(() => { updateRequest = undefined; });
    }
    return updateRequest;
}

function needsUpdate(version) {
    return version && version !== browser.runtime.getManifest().version;
}
