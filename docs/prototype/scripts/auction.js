"use strict";

const lots = [
  { id: 1, title: "Консоль «Пиксель 92»", seller: "Антон К.", condition: "Хорошее", start: 3000, step: 200, alt: "Полупрозрачная карманная консоль и картридж", package: "Консоль и картридж", provenance: "Из личной коллекции продавца", description: "Дымчатый корпус, рабочий экран и кнопки. На стекле и нижнем крае заметны следы использования." },
  { id: 2, title: "Картридж «Орбита»", seller: "Мария С.", condition: "Хорошее", start: 1600, step: 100, alt: "Игровой картридж в коробке с геометрическим рисунком", package: "Картридж и коробка", provenance: "Из личной коллекции продавца", description: "Картридж в оригинальной коробке. На углах коробки есть потёртости." },
  { id: 3, title: "Геймпад «Ультрафиолет»", seller: "Никита Р.", condition: "Хорошее", start: 2700, step: 200, alt: "Полупрозрачный фиолетовый проводной геймпад", package: "Геймпад с кабелем", provenance: "Из личной коллекции продавца", description: "Полупрозрачный фиолетовый корпус. Кабель целый, на стиках заметны следы использования." },
  { id: 4, title: "CD-плеер «Спектр»", seller: "Лена В.", condition: "Удовлетворительное", start: 3200, step: 200, alt: "Серебристый портативный CD-плеер", package: "Плеер без наушников", provenance: "Из личной коллекции продавца", description: "Серебристая крышка с потёртостями и царапинами. Диск читается, крышка закрывается." }
];

const points = [
  { id: "moscow", name: "Москва · ПВЗ на Лесной, 5", fee: 350, eta: "2–4 рабочих дня" },
  { id: "kazan", name: "Казань · ПВЗ на Баумана, 8", fee: 490, eta: "3–6 рабочих дней" }
];
const activeLot = lots[0];
const content = document.querySelector("#content");
const demoActions = document.querySelector("#demo-actions");
const dialog = document.querySelector("#dialog");
const dialogContent = document.querySelector("#dialog-content");
const announcement = document.querySelector("#announcement");
const sessionKey = "auction-hybrid-preview-01";
const favoritesKey = "auction-hybrid-favorites-01";
const extensionMs = 20_000;
const payWindow = 72 * 60 * 60 * 1000;
const signupCode = "482915";
let dialogTrigger;
let responseTimer;

function storageRead(type, key, fallback) {
  try {
    return JSON.parse(window[type].getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function storageWrite(type, key, value) {
  try { window[type].setItem(key, JSON.stringify(value)); } catch {}
}
function freshState() {
  return {
    signedIn: false, pickup: {}, lockedPoint: null, confirmedPoint: null, reminders: {}, requests: [], lastRequest: null,
    price: 4200, leader: "rival", openedAt: null, closedAt: null, endsAt: null, hardEndsAt: null,
    connection: "current", staleSnapshot: null, dropNext: false, rejectNext: false, connectionBanner: null,
    outcome: null, payment: "unpaid", supportSent: false
  };
}
let state = storageRead("sessionStorage", sessionKey, freshState());
let favorites = storageRead("localStorage", favoritesKey, []);
if (state.lastRequest?.display === "sent") state.lastRequest.display = "checking";

const action = (label, name, { primary = false, disabled = false, id } = {}) =>
  '<button class="button" type="button" data-action="' + name + '"' + (primary ? ' data-variant="primary"' : "") +
  (disabled ? " disabled" : "") + (id ? ' id="' + id + '"' : "") + ">" + UI.escape(label) + "</button>";
const link = (label, href, primary = false) => '<a class="button" href="' + href + '"' +
  (primary ? ' data-variant="primary"' : "") + ">" + UI.escape(label) + "</a>";
const back = (label, href) => '<a class="link-control" href="' + href + '">← ' + label + "</a>";
const lotLink = lot => "#lot/" + lot.id;
const nextBid = () => state.price === null ? activeLot.start : state.price + activeLot.step;
const activePoint = lot => points.find(point => point.id === (lot === activeLot && state.lockedPoint ? state.lockedPoint : state.pickup[lot.id]));
const canBid = () => state.connection === "current" && !state.outcome && Date.now() < state.endsAt && !["sent", "checking"].includes(state.lastRequest?.display);
const announce = message => { announcement.textContent = message; };

function getRoute() {
  const [view, lotId] = location.hash.slice(1).split("/");
  if (view === "lot") return { view, lot: lots.find(lot => lot.id === Number(lotId)) || activeLot };
  return { view: ["event", "live", "result", "order", "saved"].includes(view) ? view : "home", lot: activeLot };
}
let route = getRoute();

function openDemoIfNeeded() {
  if (route.view !== "live" || state.openedAt || state.outcome) return;
  state.openedAt = Date.now();
  state.endsAt = state.openedAt + 90_000;
  state.hardEndsAt = state.openedAt + 300_000;
}

function favoriteButton(id, label) {
  const saved = favorites.includes(id);
  return '<button class="button" type="button" data-favorite="' + id + '" aria-pressed="' + saved + '" aria-label="' +
    (saved ? "В избранном: " : "Сохранить: ") + UI.escape(label) + '">' +
    (saved ? "В избранном" : "Сохранить") + "</button>";
}

function outcomeLabel() {
  if (state.outcome === "cancelled") return "Торги отменены";
  if (state.outcome === "unsold") return "Не продан";
  return "Лот продан";
}

function card(lot) {
  const isCurrentLot = lot === activeLot;
  const last = isCurrentLot && state.outcome;
  const label = last ? outcomeLabel() : isCurrentLot && state.staleSnapshot ? "Данные устарели" : isCurrentLot && state.openedAt ? "Торги идут" : "В очереди";
  return UI.lotCard(lot, { href: lotLink(lot), label, tone: last || !state.openedAt || !isCurrentLot ? "neutral" : "warning",
    priceLabel: last && state.price !== null && state.outcome !== "cancelled" ? "Итоговая цена" : isCurrentLot && state.staleSnapshot ? "Последняя известная цена" :
      isCurrentLot && state.openedAt && !last && state.price !== null ? "Текущая ставка" : "Стартовая цена",
    value: isCurrentLot && state.openedAt && state.outcome !== "cancelled" ? (state.staleSnapshot ? state.staleSnapshot.price : state.price) ?? lot.start : lot.start });
}

function eventPage(home) {
  const mainAction = home ? link("Открыть аукцион", "#event", true) : link(state.outcome ? "Посмотреть итог" : "Перейти к торгам", state.outcome ? "#result" : "#live", true);
  return '<section class="hero"><div class="hero__copy"><p class="meta">Аукцион · ' + UI.date(state.openedAt ?? Date.now()) +
    '</p><h1 tabindex="-1">Карманная эпоха</h1><p class="subtitle">Ретроигры и техника из частных коллекций</p><div class="actions">' + mainAction +
    (!home ? favoriteButton("event", "Карманная эпоха") + action(state.reminders.event ? "Управлять напоминанием" : "Напомнить по email", "reminder") : "") +
    '</div></div><figure class="hero__art">' + UI.photo(activeLot) + "<figcaption>Лот 01 · Пиксель 92</figcaption></figure></section>" +
    '<section class="stack"><div class="section-heading"><h2>Лоты аукциона</h2><p class="meta">' + lots.length +
    ' лота</p></div><div class="lot-grid">' + lots.map(card).join("") + "</div></section>" +
    (!home ? '<section class="panel stack"><h2>Порядок торгов</h2><p>Лоты открываются по очереди. Если допустимая ставка принята в последние 20 секунд, время может продлиться. Предел открытого лота в этой демонстрации — пять минут.</p></section>' : "");
}

function delivery(lot) {
  const point = activePoint(lot);
  const fixed = lot === activeLot && state.confirmedPoint;
  const pending = lot === activeLot && ["sent", "checking"].includes(state.lastRequest?.display);
  return '<div class="field"><label for="pickup">Пункт выдачи</label><select class="control" id="pickup" data-pickup="' + lot.id +
    '" aria-describedby="pickup-info"' + (fixed || pending ? " disabled" : "") + '><option value="">Выбрать ПВЗ</option>' +
    points.map(item => '<option value="' + item.id + '"' + (point === item ? " selected" : "") + ">" + item.name + "</option>").join("") +
    '</select><p class="meta" id="pickup-info">' + (point ? UI.money(point.fee) + " · " + point.eta +
      (fixed ? " · ПВЗ и цена зафиксированы" : pending ? " · ждём решение по ставке" : "") : "Стоимость и срок доставки появятся после выбора.") + "</p></div>";
}
function lotPage(lot) {
  const isActive = lot === activeLot;
  const title = UI.escape(lot.title);
  return back("Все лоты", "#event") + '<div class="content-columns"><figure class="detail-figure">' + UI.photo(lot) +
    '<figcaption class="meta">Лот ' + String(lot.id).padStart(2, "0") + " · " + UI.escape(lot.condition) + " состояние</figcaption></figure>" +
    '<section class="stack"><p class="meta">Карманная эпоха</p><h1 tabindex="-1">' + title +
    '</h1><p class="subtitle">Продавец ' + UI.escape(lot.seller) + '</p><div class="panel stack" data-tone="inset">' +
    UI.price("Стартовая цена", lot.start) + UI.ledger([["Шаг ставки", lot.step]]) + delivery(lot) + '<div class="actions">' +
    link(state.outcome ? isActive ? "Посмотреть итог" : "К подборке" : isActive ? "Перейти к торгам" : "Смотреть текущий лот",
      state.outcome ? isActive ? "#result" : "#event" : "#live", true) +
    favoriteButton(lot.id, lot.title) + '</div></div></section></div><section class="panel stack"><h2>Состояние и комплект</h2><p>' + UI.escape(lot.description) + '</p>' +
    UI.ledger([["Комплект", lot.package], ["Происхождение", lot.provenance]]) + '<div class="actions">' +
    action(state.reminders["lot" + lot.id] ? "Управлять напоминанием" : "Напомнить по email", "reminder") +
    action("Нужна помощь", "support") + "</div></section>";
}

function bidNotice() {
  if (state.bidActionError) return UI.notice("Новая ставка не отправлена", state.bidActionError, "warning");
  const request = state.lastRequest;
  if (!request) return "";
  const value = UI.money(request.amount);
  const map = {
    sent: ["Ставка отправлена · " + value, "Ожидаем решение по этой заявке.", "neutral"],
    checking: ["Проверяем ставку · " + value, "Проверка ищет решение по той же заявке.", "warning"],
    accepted: ["Ставка принята · " + value, state.leader === "buyer" ? "Вы сейчас лидируете." : "Появилась более высокая ставка.", "success"],
    rejected: ["Ставка отклонена · " + value, request.detail, "danger"]
  };
  return UI.notice(...map[request.display]);
}

function connectionNotice() {
  if (state.connection === "offline") return UI.notice("Связь потеряна", "Данные устарели. Новые ставки станут доступны после получения актуального состояния.", "warning");
  if (state.connection === "recovering") return UI.notice("Обновляем торги", "Получаем актуальный снимок и проверяем вашу заявку.", "warning");
  if (state.connectionBanner) return UI.notice("Связь восстановлена", "Показываем актуальные данные.", "success");
  return "";
}

function clockText() {
  if (state.connection !== "current") return "—";
  const remaining = Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000));
  return String(Math.floor(remaining / 60)).padStart(2, "0") + ":" + String(remaining % 60).padStart(2, "0");
}

function livePage() {
  if (state.outcome) return resultPage();
  const point = activePoint(activeLot);
  const amount = nextBid();
  const compare = point && state.connection === "current" ?
    UI.ledger([["Следующая ставка", amount], ["Доставка", point.fee], ["К оплате при победе", amount + point.fee]]) : "";
  const requestControls = state.lastRequest?.display === "checking" && state.connection === "current" ? '<div class="actions">' +
    action("Проверить ставку", "check-bid") + action("Повторить ту же заявку", "retry-bid") + "</div>" : "";
  const remaining = state.endsAt - Date.now();
  const visiblePrice = state.staleSnapshot ? state.staleSnapshot.price : state.price;
  return back("Все лоты", "#event") + '<div class="content-columns trade"><div class="live-art">' + UI.photo(activeLot) +
    '</div><section class="panel stack"><p class="meta">Лот 01 · Карманная эпоха</p><h1 tabindex="-1">Консоль «Пиксель 92»</h1>' +
    UI.status("Торги идут", "warning") + connectionNotice() + '<div class="metrics">' +
    UI.price(state.staleSnapshot ? "Последняя известная цена" : visiblePrice === null ? "Стартовая цена" : "Текущая ставка", visiblePrice ?? activeLot.start) +
    UI.timer("До окончания", clockText(), remaining <= extensionMs ? "warning" : "neutral") + "</div>" +
    '<p class="meta">' + (state.staleSnapshot ? "Последний известный дедлайн: " : "Дедлайн: ") +
    UI.time(state.staleSnapshot?.endsAt ?? state.endsAt) + " мск<br>Предельный срок: " + UI.time(state.hardEndsAt) + " мск</p>" +
    '<p class="meta" id="local-close" hidden>Ожидаем подтверждения итога торгов.</p>' + delivery(activeLot) + compare +
    '<div class="actions panel-actions">' + action(state.signedIn ? "Поставить " + UI.money(amount) : "Войти и участвовать", "bid", {
      primary: true, disabled: !canBid(), id: "bid-button"
    }) + "</div>" + bidNotice() + requestControls + '<p class="meta">Оплата только после победы.</p></section></div>' +
    '<section class="panel stack"><h2>Ваши заявки по лоту</h2>' + UI.history(state.requests) + '<div class="actions">' + action("Нужна помощь", "support") + "</div></section>";
}

function resultPage() {
  if (!state.outcome) return '<section class="panel stack"><h1 tabindex="-1">Итог торгов</h1><p>Редактор ещё не подтвердил завершение лота.</p><div class="actions">' +
    link("Открыть торги", "#live", true) + "</div></section>";
  const signedResult = state.signedIn && state.requests.some(entry => entry.label === "Ставка принята");
  const descriptions = {
    won: ["Вы выиграли", "Откройте заказ, чтобы проверить сумму и оплатить покупку.", "success"],
    lost: [signedResult ? "Лот выиграл другой участник" : "Лот продан", "Торги по лоту завершены.", "neutral"],
    unsold: ["Лот не продан", "Принятых ставок не было.", "neutral"],
    cancelled: ["Торги отменены", "Редактор остановил торги. Сверьте расписание в подборке.", "warning"]
  };
  const page = state.outcome === "won" && !state.signedIn ? descriptions.lost : descriptions[state.outcome];
  const won = state.outcome === "won" && state.signedIn;
  const checking = ["sent", "checking"].includes(state.lastRequest?.display);
  return back("Все лоты", "#event") + '<div class="content-columns"><figure class="detail-figure">' + UI.photo(activeLot) +
    '<figcaption class="meta">Лот 01 · Консоль «Пиксель 92»</figcaption></figure><section class="panel stack">' +
    '<h1 tabindex="-1">Итог торгов</h1>' + UI.result(...page) + (state.price !== null && ["won", "lost"].includes(state.outcome) ?
      UI.price("Итоговая ставка", state.price) : "") + (won ? UI.ledger([["Доставка", activePoint(activeLot).fee], ["К оплате", state.price + activePoint(activeLot).fee], ["Оплатить до", UI.deadline(state.closedAt + payWindow)]]) : "") +
    bidNotice() + '<div class="actions">' + (won ? link("Открыть заказ", "#order", true) : link("К подборке", "#event", true)) +
    (checking && state.connection === "current" ? action("Проверить ставку", "check-bid") : "") +
    action("Нужна помощь", "support") + "</div></section></div>";
}

function orderPage() {
  if (state.outcome !== "won" || !state.signedIn) return '<section class="panel stack"><h1 tabindex="-1">Мой заказ</h1>' +
    UI.result("Заказов пока нет", "После подтверждённой победы заказ появится здесь.") + '<div class="actions">' +
    link("К подборке", "#event", true) + "</div></section>";
  const point = activePoint(activeLot);
  const canPay = Date.now() < state.closedAt + payWindow;
  const payment = {
    unpaid: canPay ? ["Ожидает оплаты", "Оплатите лот и доставку до указанного срока.", "warning"] : ["Срок оплаты истёк", "Новая попытка оплаты недоступна.", "warning"],
    preparing: ["Ожидаем подтверждение", "Проверяем начатую попытку оплаты.", "warning"],
    unknown: ["Проверяем оплату", "Уточняем результат у провайдера. Новая оплата появится после сверки, если это разрешено.", "warning"],
    declined: ["Оплата отклонена", canPay ? "Можно повторить оплату того же заказа." : "Срок для новой оплаты истёк.", "danger"],
    paid: ["Оплачено", "Оплата подтверждена. Продавец подготовит отправление в течение трёх рабочих дней.", "success"]
  };
  return back("Итог торгов", "#result") + '<div class="content-columns content-columns--single"><section class="panel stack"><p class="meta">Демо-заказ · Лот 01</p>' +
    '<h1 tabindex="-1">Консоль «Пиксель 92»</h1>' + UI.status("Лот выигран", "success") +
    UI.notice(...payment[state.payment]) + UI.price("Сумма заказа", state.price + point.fee) +
    UI.ledger([["Итоговая ставка", state.price], ["Доставка", point.fee], ["Пункт выдачи", point.name], ["Оплатить до", UI.deadline(state.closedAt + payWindow)]]) +
    '<div class="actions">' + (["unpaid", "declined"].includes(state.payment) && canPay ? action("Оплатить " + UI.money(state.price + point.fee), "pay", {primary: true}) : "") +
    (["unknown", "preparing"].includes(state.payment) ? action("Проверить статус", "check-payment") : "") + action("Нужна помощь", "support") +
    "</div></section></div>";
}

function savedPage() {
  const items = lots.filter(lot => favorites.includes(lot.id));
  const html = items.map(card).join("");
  return back("Все лоты", "#event") + '<section class="stack"><h1 tabindex="-1">Избранное</h1>' +
    (favorites.includes("event") ? '<article class="panel stack"><h2>Карманная эпоха</h2><div class="actions">' + link("Открыть аукцион", "#event") +
      favoriteButton("event", "Карманная эпоха") + "</div></article>" : "") +
    (html ? '<div class="lot-grid">' + html + "</div>" : favorites.includes("event") ? "" :
      UI.result("Пока ничего не сохранено", "Сохраните лот или событие, чтобы вернуться к нему.") +
      '<div class="actions">' + link("Открыть аукцион", "#event", true) + "</div>") + "</section>";
}

function render(focus = false) {
  openDemoIfNeeded();
  const isLiveView = route.view === "live" && !state.outcome;
  document.body.dataset.surface = isLiveView ? "live" : "catalog";
  const views = {home: () => eventPage(true), event: () => eventPage(false), lot: () => lotPage(route.lot), live: livePage, result: resultPage, order: orderPage, saved: savedPage};
  const previous = content.contains(document.activeElement) ? document.activeElement : null;
  const focusKey = previous?.id ? "#" + CSS.escape(previous.id) :
    previous?.dataset.action ? '[data-action="' + previous.dataset.action + '"]' :
    previous?.dataset.favorite ? '[data-favorite="' + previous.dataset.favorite + '"]' : "";
  content.innerHTML = views[route.view]();
  for (const link of document.querySelectorAll("[data-section]")) {
    if (link.dataset.section === route.view || link.dataset.section === "event" && ["lot", "live", "result"].includes(route.view)) {
      link.setAttribute("aria-current", "page");
    } else link.removeAttribute("aria-current");
  }
  if (focus === true) content.querySelector("h1").focus();
  else if (typeof focus === "string") content.querySelector(focus)?.focus({ preventScroll: true });
  else if (focusKey) content.querySelector(focusKey)?.focus({ preventScroll: true });
  renderDemoActions();
  storageWrite("sessionStorage", sessionKey, state);
}

function showDialog(html, trigger) {
  if (!dialog.open) dialogTrigger = trigger;
  dialogContent.innerHTML = html;
  if (!dialog.open) dialog.showModal();
  (dialog.querySelector("input, textarea") || dialog.querySelector("button")).focus();
}
const close = () => action("Закрыть", "close-dialog");
const formButton = label => '<button class="button" type="submit" data-variant="primary">' + label + "</button>";
const title = text => '<h2 id="dialog-title">' + text + "</h2>";

function emailForm(context, trigger) {
  const name = context === "sign-in" ? "Вход для участия" : "Напоминание по email";
  showDialog('<form class="stack" data-form="' + context + '">' + title(name) +
    '<p class="meta">Демонстрация. Письмо не отправляется.</p><div class="field"><label for="email">Email</label>' +
    '<input class="control" id="email" name="email" type="email" autocomplete="email" required></div><div class="actions">' +
    formButton(context === "sign-in" ? "Получить демо-код" : "Включить напоминание") + close() + "</div></form>", trigger);
}

function codeForm() {
  showDialog('<form class="stack" data-form="otp">' + title("Код из письма") + '<p>Демо-код: <strong>' + signupCode +
    '</strong></p><div class="field"><label for="code">Код</label><input class="control" id="code" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" aria-describedby="code-error" required>' +
    '<p class="field-error" id="code-error" role="alert" hidden>Код не совпал. Проверьте код или запросите новый.</p></div><div class="actions">' +
    formButton("Войти") + action("Запросить новый код", "new-code") + close() + "</div></form>");
}

function bidDialog(trigger) {
  if (!canBid()) return;
  if (!state.signedIn) { emailForm("sign-in", trigger); return; }
  const point = activePoint(activeLot);
  if (!point) {
    document.querySelector("#pickup").focus();
    document.querySelector("#pickup-info").textContent = "Выберите ПВЗ, чтобы узнать полную стоимость и сделать ставку.";
    document.querySelector("#pickup").setAttribute("aria-invalid", "true");
    announce("Выберите пункт выдачи перед ставкой.");
    return;
  }
  const amount = nextBid();
  showDialog(title("Подтвердите ставку") + UI.ledger([["Ставка", amount], ["Доставка", point.fee], ["К оплате при победе", amount + point.fee]]) +
    '<p class="meta">При первой принятой ставке ПВЗ и цена доставки сохраняются для этого лота.</p><div class="actions">' +
    '<button class="button" type="button" data-variant="primary" data-action="confirm-bid" data-amount="' + amount +
    '">Подтвердить ' + UI.money(amount) + "</button>" + close() + "</div>", trigger);
}

function reminderTarget() {
  return route.view === "lot" ? "lot" + route.lot.id : "event";
}

function supportDialog(trigger) {
  showDialog('<form class="stack" data-form="support">' + title("Нужна помощь") +
    (state.supportSent ? UI.notice("Обращение принято", "В пилоте ответ придёт по email.", "success") : "") +
    '<p class="meta">' + (route.view === "order" ? "Обращение о демо-заказе" : "Обращение по лоту") +
    '</p><div class="field"><label for="support-email">Email для ответа</label>' +
    '<input class="control" id="support-email" name="email" type="email" autocomplete="email" required></div><div class="field"><label for="message">Что произошло?</label>' +
    '<textarea class="control" id="message" rows="3" maxlength="500" required></textarea></div><div class="actions">' +
    formButton("Отправить демо-обращение") + close() + "</div></form>", trigger);
}

function applyAcceptedBid(tender, now) {
  state.price = tender.amount;
  state.leader = tender.actor;
  const previous = state.endsAt;
  if (state.endsAt - now <= extensionMs) state.endsAt = Math.min(state.hardEndsAt, now + extensionMs);
  return state.endsAt > previous;
}

function rivalBid() {
  const now = Date.now();
  if (state.outcome || !state.endsAt || now >= state.endsAt) return;
  const extended = applyAcceptedBid({ actor: "rival", amount: nextBid() }, now);
  if (state.connection === "current") announce(extended ? "Цена изменилась. Торги продлены." : "Цена изменилась.");
}

function decideBid(amount) {
  if (state.connection !== "current" || state.outcome) {
    const text = state.outcome ? "Торги завершены. Откройте подтверждённый итог." : "Соединение потеряно. Проверьте актуальные данные перед новой ставкой.";
    state.bidActionError = text;
    announce(text);
    render();
    return;
  }
  if (!state.signedIn || ["sent", "checking"].includes(state.lastRequest?.display)) return;
  const point = activePoint(activeLot);
  if (!point) return;
  const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : String(Date.now());
  const request = { id, amount, at: Date.now(), display: "sent", decision: "accepted", detail: "", extended: false };
  if (state.rejectNext) {
    state.rejectNext = false;
    rivalBid();
  }
  if (request.at >= state.endsAt) {
    request.decision = "rejected";
    request.detail = "Дедлайн прошёл. Откройте подтверждённый итог торгов.";
  } else if (amount !== nextBid()) {
    request.decision = "rejected";
    request.detail = "Цена изменилась. Следующая ставка — " + UI.money(nextBid()) + ". Подтвердите её отдельно.";
  } else {
    request.extended = applyAcceptedBid({ actor: "buyer", amount }, request.at);
    state.lockedPoint ??= point.id;
  }
  state.lastRequest = request;
  state.bidActionError = null;
  const loseResponse = state.dropNext;
  state.dropNext = false;
  announce("Ставка отправлена.");
  render("#bid-button");
  responseTimer = setTimeout(() => {
    if (state.lastRequest?.id !== id) return;
    if (loseResponse || state.connection !== "current") {
      request.display = "checking";
      announce("Проверяем ставку.");
      render('[data-action="check-bid"]');
    } else revealBid();
  }, 720);
}

function revealBid() {
  const request = state.lastRequest;
  if (!request || state.connection !== "current") return;
  request.display = request.decision;
  if (request.decision === "accepted") state.confirmedPoint = state.lockedPoint;
  const label = request.decision === "accepted" ? "Ставка принята" : "Ставка отклонена";
  if (!state.requests.some(entry => entry.id === request.id)) {
    state.requests.unshift({ id: request.id, at: request.at, amount: request.amount, label, detail: request.detail });
  }
  announce(label + " · " + UI.money(request.amount) + (request.extended ? ". Торги продлены." : "."));
  render("#bid-button");
}

function finish(outcome) {
  if (state.outcome || state.pendingOutcome) return;
  state.closedAt = Date.now();
  if (state.connection === "current") {
    state.outcome = outcome;
    if (route.view === "live") location.hash = "#result";
    else render();
  } else {
    state.pendingOutcome = outcome;
    storageWrite("sessionStorage", sessionKey, state);
  }
}

function tick() {
  if (!state.endsAt || state.outcome || state.pendingOutcome) return;
  const remaining = state.endsAt - Date.now();
  if (route.view === "live") {
    const timer = content.querySelector(".timer strong");
    if (timer) {
      timer.textContent = clockText();
      timer.parentElement.dataset.tone = remaining <= extensionMs ? "warning" : "neutral";
    }
    const localClose = content.querySelector("#local-close");
    if (localClose) localClose.hidden = remaining > 0 || state.connection !== "current";
    if (remaining <= 0) {
      const button = content.querySelector("#bid-button");
      if (button) button.disabled = true;
    }
  }
  if (remaining <= -650) finish(state.leader === "buyer" ? "won" : state.leader ? "lost" : "unsold");
}

function restoreConnection() {
  if (state.connection === "current") return;
  state.connection = "recovering";
  announce("Обновляем торги.");
  render();
  setTimeout(() => {
    if (state.connection !== "recovering") return;
    state.connection = "current";
    state.connectionBanner = true;
    state.staleSnapshot = null;
    state.bidActionError = null;
    if (["sent", "checking"].includes(state.lastRequest?.display)) revealBid();
    if (state.pendingOutcome) {
      state.outcome = state.pendingOutcome;
      state.pendingOutcome = null;
      if (route.view === "live") location.hash = "#result";
    }
    announce("Связь восстановлена. Данные обновлены.");
    render();
  }, 480);
}

function paymentDemo(status) {
  if (!["preparing", "unknown"].includes(state.payment)) return;
  state.payment = status;
  announce({ unknown: "Проверяем оплату.", declined: "Оплата отклонена.", paid: "Оплата подтверждена." }[status]);
  render();
}

function renderDemoActions() {
  const focused = demoActions.contains(document.activeElement) ? document.activeElement.dataset.action : null;
  const isAuctionLive = state.openedAt && !state.outcome && !state.pendingOutcome;
  const paymentPending = ["preparing", "unknown"].includes(state.payment);
  demoActions.innerHTML = '<div class="actions">' + (isAuctionLive ?
    action("Ставка соперника", "rival") +
    action(state.connection === "current" ? "Потерять связь" : "Восстановить связь", "toggle-connection") +
    action(state.dropNext ? "Ответ следующей ставки будет потерян" : "Потерять ответ следующей ставки", "drop-next", { disabled: state.dropNext }) +
    action(state.rejectNext ? "Следующая ставка встретит новую цену" : "Смоделировать новую цену перед ставкой", "reject-next", { disabled: state.rejectNext }) +
    action("Завершить лот сейчас", "end-lot") + action("Отменить лот", "cancel-lot") : "") +
    (state.pendingOutcome ? action("Восстановить связь", "toggle-connection") : "") +
    (paymentPending ? action("Неизвестный результат оплаты", "payment-unknown") + action("Отклонить оплату", "payment-declined") +
    action("Подтвердить оплату", "payment-paid") : "") + action("Начать заново", "reset") +
    '</div><p class="meta">Изменения действуют в этой вкладке. Для симуляции платёжного провайдера сначала откройте выигранный заказ.</p>';
  if (focused) {
    const control = demoActions.querySelector('[data-action="' + focused + '"]:enabled') ?? document.querySelector("#demo-controls summary");
    control.focus({ preventScroll: true });
  }
}

const handlers = {
  bid: (_, trigger) => bidDialog(trigger),
  "confirm-bid": (_, trigger) => { dialog.close(); decideBid(Number(trigger.dataset.amount)); },
  "new-code": () => emailForm("sign-in"),
  "close-dialog": () => dialog.close(),
  "check-bid": revealBid,
  "retry-bid": revealBid,
  reminder: (_, trigger) => {
    const target = reminderTarget();
    if (state.reminders[target]) {
      showDialog(title("Напоминание включено") + '<div class="actions">' + action("Отключить", "reminder-off") + close() + "</div>", trigger);
    } else emailForm("reminder", trigger);
  },
  "reminder-off": () => { delete state.reminders[reminderTarget()]; dialog.close(); render(); announce("Напоминание отключено."); },
  support: (_, trigger) => supportDialog(trigger),
  pay: (_, trigger) => {
    if (!["unpaid", "declined"].includes(state.payment) || Date.now() >= state.closedAt + payWindow) return;
    showDialog(title("Демонстрационная оплата") + '<p>Подтвердите платёж за лот и доставку. Деньги в демонстрации не переводятся.</p><div class="actions">' +
      action("Подтвердить платёж", "confirm-payment", { primary: true }) + close() + "</div>", trigger);
  },
  "confirm-payment": () => {
    dialog.close();
    if (!["unpaid", "declined"].includes(state.payment) || Date.now() >= state.closedAt + payWindow) { render(); return; }
    state.payment = "preparing";
    announce("Ожидаем подтверждение оплаты.");
    render('[data-action="check-payment"]');
  },
  "check-payment": () => announce("Проверяем ту же платёжную попытку. Нового результата пока нет."),
  "payment-unknown": () => paymentDemo("unknown"),
  "payment-declined": () => paymentDemo("declined"),
  "payment-paid": () => paymentDemo("paid"),
  rival: () => { rivalBid(); render(); },
  "drop-next": () => { state.dropNext = true; render(); },
  "reject-next": () => { state.rejectNext = true; render(); },
  "toggle-connection": () => {
    if (state.connection !== "current") { restoreConnection(); return; }
    state.connection = "offline";
    state.staleSnapshot = { price: state.price, endsAt: state.endsAt };
    state.connectionBanner = false;
    if (state.lastRequest?.display === "sent") state.lastRequest.display = "checking";
    announce("Связь потеряна. Данные устарели.");
    render();
  },
  "end-lot": () => {
    if (Date.now() < state.endsAt) state.endsAt = Date.now();
    tick();
  },
  "cancel-lot": () => finish("cancelled"),
  reset: () => {
    clearTimeout(responseTimer);
    state = freshState();
    location.hash = "";
    route = getRoute();
    render(true);
  }
};

document.addEventListener("click", event => {
  const trigger = event.target.closest("[data-action]");
  if (trigger) handlers[trigger.dataset.action]?.(event, trigger);
  const favorite = event.target.closest("[data-favorite]");
  if (!favorite) return;
  const id = favorite.dataset.favorite === "event" ? "event" : Number(favorite.dataset.favorite);
  const saved = favorites.includes(id);
  favorites = saved ? favorites.filter(item => item !== id) : [...favorites, id];
  storageWrite("localStorage", favoritesKey, favorites);
  announce(saved ? "Убрано из избранного." : "Сохранено в избранное.");
  render(favorite.dataset.favorite === "event" && route.view === "saved" && saved ? true : false);
});

document.querySelector(".skip").addEventListener("click", event => {
  event.preventDefault();
  content.focus();
  content.scrollIntoView();
});

content.addEventListener("change", event => {
  const field = event.target.closest("[data-pickup]");
  if (!field) return;
  state.pickup[field.dataset.pickup] = field.value;
  render("#pickup");
});

dialog.addEventListener("submit", event => {
  event.preventDefault();
  const form = event.target;
  const kind = form.dataset.form;
  if (kind === "sign-in") { codeForm(); return; }
  if (kind === "otp") {
    const code = form.elements.code;
    if (code.value !== signupCode) {
      code.setAttribute("aria-invalid", "true");
      document.querySelector("#code-error").hidden = false;
      code.focus();
      return;
    }
    state.signedIn = true;
    announce("Вход подтверждён. Теперь можно сделать ставку.");
  } else if (kind === "reminder") {
    state.reminders[reminderTarget()] = true;
    announce("Демо-напоминание включено.");
  } else if (kind === "support") {
    state.supportSent = true;
    showDialog(title("Обращение принято") + '<p>В пилоте ответ придёт по email.</p>' + close());
    storageWrite("sessionStorage", sessionKey, state);
    return;
  }
  dialog.close();
  render(kind === "otp" ? "#bid-button" : '[data-action="reminder"]');
});

dialog.addEventListener("close", () => {
  if (dialogTrigger?.isConnected) dialogTrigger.focus();
  dialogTrigger = null;
});

window.addEventListener("hashchange", () => {
  route = getRoute();
  render(true);
});
render();
setInterval(tick, 200);
