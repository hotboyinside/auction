"use strict";

const UI = (() => {
  const formatMoney = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });
  const formatDate = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });
  const formatDeadline = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Moscow" });
  const formatTime = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Moscow" });
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const money = value => formatMoney.format(value);
  const date = value => formatDate.format(value) + " мск";
  const deadline = value => formatDeadline.format(value) + " мск";
  const time = value => formatTime.format(value);

  function photo(lot) {
    return '<div class="photo" data-lot="' + escape(lot.id) + '" role="img" aria-label="' + escape(lot.alt) + '"></div>';
  }

  function status(label, tone = "neutral") {
    return '<span class="status" data-tone="' + escape(tone) + '">' + escape(label) + "</span>";
  }

  function notice(title, text, tone = "neutral") {
    return '<div class="notice" data-tone="' + escape(tone) + '"><p><strong>' +
      escape(title) + "</strong></p><p>" + escape(text) + "</p></div>";
  }

  function price(label, value, compact = false) {
    return '<div class="price"' + (compact ? ' data-size="compact"' : "") + '><p class="meta">' + escape(label) +
      '</p><strong class="money">' + money(value) + "</strong></div>";
  }

  function timer(label, seconds, tone = "neutral") {
    return '<div class="timer" data-tone="' + escape(tone) + '"><p class="meta">' + escape(label) +
      '</p><strong class="number" role="timer" aria-live="off">' + escape(seconds) + "</strong></div>";
  }

  function ledger(items) {
    return '<dl class="ledger">' + items.map(([name, value]) => "<div><dt>" + escape(name) +
      "</dt><dd>" + (typeof value === "number" ? '<span class="money">' + money(value) + "</span>" : escape(value)) + "</dd></div>").join("") + "</dl>";
  }

  function lotCard(lot, { href, label, tone, priceLabel, value }) {
    return '<article class="lot-card"><a href="' + escape(href) + '">' + photo(lot) +
      '<div class="lot-card__copy"><p class="meta">Лот ' + String(lot.id).padStart(2, "0") + "</p>" +
      "<h3>" + escape(lot.title) + "</h3>" + status(label, tone) + price(priceLabel, value, true) + "</div></a></article>";
  }

  function history(entries) {
    if (!entries.length) return '<p class="meta">Ваши подтверждённые решения по ставкам появятся здесь.</p>';
    return '<ol class="history">' + entries.map(entry => "<li><span><strong>" + escape(entry.label) +
      '</strong></span><strong class="money">' + money(entry.amount) + '</strong><span class="meta">' +
      time(entry.at) + " мск" + (entry.detail ? " · " + escape(entry.detail) : "") + "</span></li>").join("") + "</ol>";
  }

  function result(title, text, tone = "neutral") {
    return '<div class="result stack stack-tight" data-tone="' + escape(tone) + '"><h2>' + escape(title) +
      "</h2><p>" + escape(text) + "</p></div>";
  }

  return { escape, money, date, deadline, time, photo, status, notice, price, timer, ledger, lotCard, history, result };
})();
