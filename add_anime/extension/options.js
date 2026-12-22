const form = document.querySelector("form");
const field = document.querySelector("#vault");
const button = document.querySelector("button");
const statusLine = document.querySelector("output");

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
        statusLine.textContent = message.action === "setVault"
            ? "Сохранено. Папка заметок — " + response.directory
            : "Помощник подключён. Папка заметок — " + response.directory;
    } catch {
        statusLine.textContent = "Установи или обнови помощник до версии 1.1.0 и перезагрузи страницу.";
    } finally {
        button.disabled = field.disabled = false;
    }
}

form.addEventListener("submit", event => {
    event.preventDefault();
    configure({ action: "setVault", vault: field.value.trim() });
});
configure({ action: "getVault" });
