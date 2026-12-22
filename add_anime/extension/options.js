const form = document.querySelector("form");
const field = document.querySelector("#vault");
const button = document.querySelector("button");
const statusLine = document.querySelector("output");
const helper = document.querySelector("#helper");

async function showHelper(version) {
    if (!version) {
        helper.textContent = "Для автообновлений один раз установи новый помощник вручную.";
        return;
    }
    if (needsUpdate(version)) {
        helper.textContent = "Проверяю обновление помощника…";
        try {
            version = await updateHelper();
        } catch {
            helper.textContent = "Обновление не удалось. Работает версия " + version + ". Повтори, обновив страницу.";
            return;
        }
    }
    helper.textContent = "Помощник " + version + " подключён.";
}

async function configure(message) {
    button.disabled = field.disabled = true;
    try {
        const response = await browser.runtime.sendNativeMessage("anime_to_obsidian", message);
        if (response.error) {
            statusLine.textContent = response.error;
            return;
        }
        if (!response.vault) throw new Error();
        field.value = response.vault;
        if (message.action === "getVault") showHelper(response.helperVersion);
        statusLine.textContent = message.action === "setVault"
            ? "Сохранено. Папка заметок — " + response.directory
            : "Помощник подключён. Папка заметок — " + response.directory;
    } catch {
        statusLine.textContent = "Установи помощник из последнего релиза и обнови страницу.";
    } finally {
        button.disabled = field.disabled = false;
    }
}

form.addEventListener("submit", event => {
    event.preventDefault();
    configure({ action: "setVault", vault: field.value.trim() });
});
configure({ action: "getVault" });
