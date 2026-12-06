"use strict";

const auctionSection = document.querySelector("#auction-examples");
const resultSection = document.querySelector("#results-examples");
const feedbackSection = document.querySelector("#feedback-examples");
const exampleDialog = document.querySelector("#example-dialog");
let dialogSource;

const exampleLot = { id: 1, title: "Консоль «Пиксель 92»", alt: "Полупрозрачная карманная консоль и картридж" };
const panel = (heading, html, dark = false) => '<section class="panel stack"' +
  (dark ? ' data-surface="live"' : "") + "><h3>" + heading + "</h3>" + html + "</section>";

auctionSection.innerHTML =
  panel("Карточка лота", UI.lotCard(exampleLot, { href: "index.html#lot/1", label: "В очереди", priceLabel: "Стартовая цена", value: 3000 })) +
  panel("Цена, ставка и таймер", '<div class="metrics">' +
    UI.price("Текущая ставка", 4200) + UI.timer("До окончания", "00:42") + "</div>" +
    UI.ledger([["Следующая ставка", 4400], ["Доставка", 350], ["К оплате при победе", 4750]]) +
    '<button class="button" data-variant="primary" type="button" data-example-dialog>Поставить 4 400 ₽</button>', true) +
  panel("История собственных заявок", UI.history([
    { label: "Ставка отклонена", amount: 4600, at: Date.UTC(2026, 11, 18, 16, 1, 21), detail: "Цена изменилась." },
    { label: "Ставка принята", amount: 4200, at: Date.UTC(2026, 11, 18, 16, 0, 55) }
  ]));

resultSection.innerHTML =
  panel("Итоги торгов", UI.result("Вы выиграли", "Откройте заказ, чтобы проверить сумму и оплатить покупку.", "success") +
    UI.result("Лот выиграл другой участник", "Итоговая ставка · 4 600 ₽") +
    UI.result("Лот не продан", "Принятых ставок не было.") +
    UI.result("Торги отменены", "Редактор остановил торги. Сверьте расписание в подборке.", "warning")) +
  panel("Отправка ставки", UI.notice("Ставка отправлена", "Ожидаем решение по заявке.") +
    UI.notice("Проверяем ставку", "После потери ответа проверяем ту же заявку.", "warning") +
    UI.notice("Ставка принята", "Вы сейчас лидируете.", "success") +
    UI.notice("Ставка отклонена", "Цена изменилась. Подтвердите новую сумму отдельно.", "danger"), true) +
  panel("Состояния оплаты", UI.notice("Ожидает оплаты", "Оплатите лот и доставку до указанного срока.", "warning") +
    UI.notice("Проверяем оплату", "Уточняем результат у провайдера.", "warning") +
    UI.notice("Оплата отклонена", "Повтор доступен до дедлайна того же заказа.", "danger") +
    UI.notice("Оплачено", "Оплата подтверждена провайдером.", "success"));

feedbackSection.insertAdjacentHTML("beforeend",
  panel("Ошибка и восстановление", UI.notice("Не удалось загрузить лот", "Повторите попытку или откройте подборку.", "danger") +
    '<a class="link-control" href="index.html#event">Открыть подборку</a>') +
  panel("Связь на торгах", UI.notice("Связь потеряна", "Данные устарели, новые ставки временно недоступны.", "warning") +
    UI.notice("Обновляем торги", "Получаем актуальный снимок.") +
    UI.notice("Связь восстановлена", "Показываем актуальные данные.", "success") +
    '<div class="metrics">' + UI.price("Последняя известная ставка", 4200) +
    UI.timer("Таймер недоступен", "—") + "</div>", true) +
  panel("Таймер у дедлайна", '<div class="metrics">' + UI.timer("До окончания", "00:09", "warning") +
    UI.timer("Ожидаем итог", "00:00") + "</div>", true));

document.addEventListener("click", event => {
  const button = event.target.closest("[data-example-dialog]");
  if (!button) return;
  dialogSource = button;
  exampleDialog.dataset.surface = button.closest('[data-surface="live"]') ? "live" : "catalog";
  exampleDialog.showModal();
});
exampleDialog.addEventListener("close", () => dialogSource?.focus());
document.querySelector("#example-save").addEventListener("click", event => {
  const button = event.currentTarget;
  const saved = button.getAttribute("aria-pressed") !== "true";
  button.setAttribute("aria-pressed", String(saved));
  button.textContent = saved ? "В избранном" : "Сохранить";
});
