async function readAnime() {
    const url = location.href.split(/[?#]/)[0];
    const heading = document.querySelector('h1[itemprop*="name"]') ?? document.querySelector("main [data-id] h1");
    const title = heading?.textContent.trim();
    if (!title) return { error: "Не найдено название. Дождись загрузки карточки." };

    const order = 'main button[data-hotkey-id="viewingOrder"]';
    const modern = document.querySelector(order);
    const button = modern ?? document.querySelector('div[id*="view-list-button"]');
    const list = modern ? order + " + * section ol > li" : "div.view-list.bordered";
    const links = () => [...document.querySelectorAll(list + ' a[href*="/catalog/item/"]')];
    let items = links();
    if (!items.length && (button || document.querySelector("div.view-list.bordered"))) {
        button?.click();
        for (let i = 0; i < 50 && !items.length; i++) {
            await new Promise(resolve => setTimeout(resolve, 100));
            items = links();
        }
        if (!items.length) return { error: "Порядок просмотра не загрузился. Повтори попытку." };
    }
    const seasons = items.length ? items.map(link => ({
        title: link.textContent.trim(),
        url: link.href.split(/[?#]/)[0]
    })) : [{ title, url }];
    return { title, url, seasons };
}
