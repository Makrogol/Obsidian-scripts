const fs = require("node:fs");
const path = require("node:path");
const { planUpdate } = require("./notes.cjs");
const { getVault, setVault } = require("./settings.cjs");
const { updateHelper } = require("./updater.cjs");
const { version } = require("./extension/manifest.json");

function saveNote(page, directory) {
    if (!fs.lstatSync(directory).isDirectory()) throw new Error("Проверь путь к папке Аниме.");
    const notes = fs.readdirSync(directory, { withFileTypes: true })
        .filter(entry => entry.isFile() && /\.md$/i.test(entry.name))
        .map(entry => ({
            name: entry.name,
            text: fs.readFileSync(path.join(directory, entry.name), "utf8")
        }));
    const { status, name, count, suffix } = planUpdate(page, notes);
    const file = path.join(directory, name);
    if (status === "created") {
        fs.writeFileSync(file, suffix, { flag: "wx" });
    } else if (status === "updated") {
        const { O_RDWR, O_APPEND, O_NOFOLLOW } = fs.constants;
        const fd = fs.openSync(file, O_RDWR | O_APPEND | (O_NOFOLLOW ?? 0));
        try {
            const original = notes.find(note => note.name === name).text;
            if (fs.readFileSync(fd, "utf8") !== original) {
                throw new Error("Заметка изменилась во время проверки. Нажми кнопку ещё раз.");
            }
            fs.writeFileSync(fd, suffix);
        } finally {
            fs.closeSync(fd);
        }
    }
    return { status, name, count };
}

async function readMessage(input) {
    let buffer = Buffer.alloc(0);
    for await (const chunk of input) {
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length < 4) continue;
        const size = buffer.readUInt32LE(0);
        if (!size || size > 1024 * 1024) throw new Error("Неверный размер сообщения Firefox.");
        if (buffer.length >= 4 + size) {
            return JSON.parse(buffer.toString("utf8", 4, 4 + size));
        }
    }
    throw new Error("Неполное сообщение Firefox.");
}

async function main() {
    let response;
    try {
        const message = await readMessage(process.stdin);
        if (message.action === "updateHelper") {
            response = { helperVersion: await updateHelper(message) };
        } else if (message.action === "getVault") response = getVault();
        else if (message.action === "setVault") response = setVault(message.vault);
        else response = saveNote(message, getVault().directory);
    } catch (error) {
        const messages = {
            ENOENT: "Не найдена папка Аниме или заметка. Проверь путь в настройках расширения.",
            EEXIST: "Файл с таким именем уже есть. Проверь его и повтори попытку.",
            EACCES: "Нет доступа к папке. Проверь права на запись.",
            EPERM: "Система не разрешила доступ к папке хранилища.",
            ENAMETOOLONG: "Название аниме слишком длинное для имени файла."
        };
        response = { error: messages[error.code] ?? error.message };
    }
    const body = Buffer.from(JSON.stringify({ helperVersion: version, ...response }));
    const header = Buffer.alloc(4);
    header.writeUInt32LE(body.length);
    process.stdout.write(Buffer.concat([header, body]));
}

if (require.main === module) main();
module.exports = { saveNote, readMessage };
