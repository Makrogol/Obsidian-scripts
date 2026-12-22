async function readAnime() {
    const url = location.href.split(/[?#]/)[0];
    const title = document.querySelector('h1[itemprop*="name"]')?.textContent.trim();
    if (!title) return { error: "Не найдено название. Дождись загрузки карточки." };

    const links = () => [...document.querySelectorAll('div.view-list.bordered a[href*="/catalog/item/"]')];
    const button = document.querySelector('div[id*="view-list-button"]');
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
