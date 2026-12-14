// Розыгрыши: участие покупателя, подведение итогов и победители. Правила и тексты — lib/raffle.js.
import { randomInt } from "node:crypto";
import * as R from "./repo.js";
import { sendMail, sendTelegram } from "./notify.js";
import { slugify } from "../models.js";
import { mergeCompany } from "../content.js";
import { SITE_URL } from "../site.js";
import { cleanRaffle, dayStart, LOCKED, makeTickets, phase, pickWinners, qualifies, ruDay, terms, ticketCount } from "../raffle.js";

const fail = (error, status = 400) => ({ error, status });
const company = async () => mergeCompany((await R.getSettings()).company);

// Участники с билетами: владелица может исключить адреса (свой, сотрудников, родственников)
async function pool(r) {
  const entries = (await R.raffleEntries(r.id)).filter(e => !(r.exclude || []).includes(String(e.email || "").toLowerCase()));
  const orders = await R.ordersOfCustomers(entries.map(e => e.customer_id));
  return { entries, orders };
}

// ---------- страница розыгрыша ----------
export async function publicRaffle(slug) {
  const r = await R.raffleBySlug(slug);
  if (!r || r.status === "draft") return null;
  const { id, exclude, result, ...pub } = r;
  return { ...pub, terms: terms(r, await company()), participants: result?.people ?? (await R.raffleEntries(id)).length,
    result: result ? { count: result.count, winners: result.winners.map(w => w.n), replaced: (result.replaced || []).map(w => w.n) } : null };
}

// Покупатель: вошедший в кабинет или открывший в этом браузере заказ по личной ссылке
async function buyerIds(customerId, access) {
  if (customerId && await R.customerById(customerId)) return [customerId];
  return R.customersOfOrders(access);
}

export async function myRaffle(slug, customerId, access) {
  const r = await R.raffleBySlug(slug);
  if (!r || r.status === "draft") return fail("Розыгрыш не найден.", 404);
  const ids = await buyerIds(customerId, access);
  if (!ids.length) return { known: false };
  const entered = (await R.raffleEntries(r.id)).filter(e => ids.includes(e.customer_id)).map(e => e.customer_id);
  const orders = await R.ordersOfCustomers(entered.length ? entered : ids);
  const count = (entered.length ? entered : ids).reduce((a, c) => a + ticketCount(r, orders.filter(o => o.customer_id === c)), 0);
  return { known: true, entered: entered.length > 0, tickets: count,
    numbers: r.result ? (r.result.tickets || []).filter(t => ids.includes(t.c)).map(t => t.n) : null,
    won: r.result ? r.result.winners.filter(w => ids.includes(w.c)).map(w => w.n) : [] };
}

export async function enterRaffle(slug, customerId, access, { agree, ip }) {
  const r = await R.raffleBySlug(slug);
  if (!r || r.status === "draft") return fail("Розыгрыш не найден.", 404);
  if (phase(r) !== "open") return fail("Сейчас участвовать нельзя: срок ещё не начался или уже закончился.");
  if (agree !== true) return fail("Подтвердите согласие с условиями розыгрыша.");
  const ids = await buyerIds(customerId, access);
  if (!ids.length) return fail("Войдите в личный кабинет, чтобы участвовать.", 401);
  for (const c of ids) await R.addRaffleEntry(r.id, c, { at: new Date().toISOString(), ip, terms: terms(r, await company()) });
  return myRaffle(slug, customerId, access);
}

export async function leaveRaffle(slug, customerId, access) {
  const r = await R.raffleBySlug(slug);
  if (!r || r.status !== "active") return fail("После подведения итогов отказаться от участия на сайте нельзя — напишите нам.");
  const ids = await buyerIds(customerId, access);
  if (ids.length) await R.removeRaffleEntry(r.id, ids);
  return myRaffle(slug, customerId, access);
}

// ---------- админка ----------
export async function raffleForAdmin(id) {
  const r = await R.raffleById(id);
  if (!r) return null;
  const { entries, orders } = await pool(r);
  const live = entries.map(e => {
    const mine = orders.filter(o => o.customer_id === e.customer_id), ok = mine.filter(o => qualifies(r, o));
    return { c: e.customer_id, email: e.email || "", tg: e.tg_name ? "@" + e.tg_name : e.tg_id ? "Telegram" : "", at: e.created_at,
      tickets: r.result ? (r.result.tickets || []).filter(t => t.c === e.customer_id).length : ticketCount(r, mine), orders: ok.map(o => R.orderCode(o.id)), sum: ok.reduce((a, o) => a + o.total, 0) };
  });
  const contact = new Map(live.map(p => [p.c, p]));
  const winner = w => ({ ...w, email: contact.get(w.c)?.email || "", tg: contact.get(w.c)?.tg || "", orders: contact.get(w.c)?.orders || [] });
  const { result, ...rest } = r;
  return { ...rest, terms: terms(r, await company()), participants: live.sort((a, b) => b.tickets - a.tickets),
    tickets: result ? result.count : live.reduce((a, p) => a + p.tickets, 0),
    result: result ? { count: result.count, people: result.people, winners: result.winners.map(winner), replaced: (result.replaced || []).map(winner) } : null };
}

export async function rafflesForAdmin() {
  const out = [];
  for (const r of await R.getRaffles()) {
    const { result, ...rest } = r;
    out.push({ ...rest, people: result?.people ?? (await R.raffleEntries(r.id)).length, won: result ? result.winners.map(w => w.n) : null });
  }
  return out;
}

export async function saveRaffle(id, b) {
  const { data, error } = cleanRaffle(b);
  if (error) return fail(error);
  if (!id) {
    const taken = new Set((await R.getRaffles()).map(r => r.slug)), base = slugify(data.title).slice(0, 60);
    let slug = base;
    for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
    return { id: (await R.insertRaffle(slug, data)).id };
  }
  const cur = await R.raffleById(id);
  if (!cur) return fail("Розыгрыш не найден.", 404);
  if (!["draft", "active"].includes(cur.status)) return fail("Розыгрыш завершён — изменить его нельзя.");
  if (cur.status === "active" && LOCKED.some(k => data[k] !== cur[k])) return fail("Розыгрыш опубликован: приз, сроки и правила менять нельзя, от них зависят шансы участников.");
  return (await R.updateRaffle(id, cur.status, { data })) ? { id } : fail("Розыгрыш изменился — обновите страницу.", 409);
}

export async function raffleAction(id, { action, place }) {
  const r = await R.raffleById(id);
  if (!r) return fail("Розыгрыш не найден.", 404);
  const stale = fail("Розыгрыш изменился — обновите страницу.", 409);

  if (action === "publish") {
    if (r.status !== "draft") return stale;
    if (phase({ ...r, status: "active" }) === "wait") return fail("Срок участия уже прошёл — поправьте даты.");
    return (await R.updateRaffle(id, "draft", { status: "active" })) ? { ok: true } : stale;
  }
  if (action === "cancel") return r.status === "active" && (await R.updateRaffle(id, "active", { status: "canceled" })) ? { ok: true } : stale;
  if (action === "delete") return (await R.deleteRaffleDraft(id)) ? { ok: true } : fail("Удалить можно только черновик.");

  if (action === "draw") {
    if (r.status !== "active") return fail("Итоги уже подведены или розыгрыш отменён.", 409);
    if (Date.now() < dayStart(r.drawAt)) return fail(`Итоги можно подвести ${ruDay(r.drawAt)} — так указано в условиях.`);
    const { entries, orders } = await pool(r);
    const tickets = makeTickets(r, entries, orders);
    if (!tickets.length) return fail("Нет ни одного билета: никто из участников не выполнил условия.");
    const winners = pickWinners(tickets, r.winners, randomInt);
    const saved = await R.saveDraw(id, { rev: 1, count: tickets.length, people: new Set(tickets.map(t => t.c)).size, tickets, winners, replaced: [] });
    return saved ? { ok: true } : stale;
  }

  const w = r.result?.winners?.[place];
  if (r.status !== "drawn" || !w?.c) return fail("Победитель не найден.", 404);

  // Победитель не ответил или отказался: вместо него — другой случайный билет, прежний остаётся в истории
  if (action === "replace") {
    const used = [...r.result.winners, ...r.result.replaced].map(x => x.c);
    const [next] = pickWinners(r.result.tickets, 1, randomInt, used);
    if (!next) return fail("Других участников с билетами нет.");
    const winners = r.result.winners.map((x, i) => (i === place ? next : x));
    const replaced = [...r.result.replaced, { ...w, at: new Date().toISOString() }];
    return (await R.saveResult(id, { ...r.result, winners, replaced })) ? { ok: true } : stale;
  }
  if (action === "notify") {
    const c = await R.customerById(w.c), co = await company();
    if (!c?.email && !c?.tg_id) return fail("У победителя нет ни email, ни Telegram.");
    const url = `${SITE_URL}/raffles/${r.slug}`;
    const reply = `Чтобы получить приз, ответьте на это письмо${co.email ? ` или напишите на ${co.email}` : ""}. Мы ждём ответа ${r.replyDays} дн.`;
    const mailed = c.email ? await sendMail(c.email, `Вы выиграли в розыгрыше «${r.title}»`, { title: "Поздравляем, вы выиграли!",
      intro: `В розыгрыше «${r.title}» выиграл ваш билет №${w.n}. Приз: ${r.prize}.`, paragraphs: [reply], button: { label: "Посмотреть итоги", url },
      note: ["Мы никогда не просим оплатить приз, прислать данные карты или код из СМС."] }) : false;
    const tg = c.tg_id ? await sendTelegram(c.tg_id, `Поздравляем! В розыгрыше «${r.title}» выиграл ваш билет №${w.n}.\nПриз: ${r.prize}.\n\nЧтобы получить приз, напишите нам${co.email ? ` на ${co.email}` : ""}. Мы ждём ответа ${r.replyDays} дн.\n${url}`) : false;
    if (!mailed && !tg) return fail("Не получилось отправить. Причина — в разделе «Письма».", 502);
    const winners = r.result.winners.map((x, i) => (i === place ? { ...x, notifiedAt: new Date().toISOString() } : x));
    await R.saveResult(id, { ...r.result, winners });
    return { ok: true, mailed, tg };
  }
  return fail("Неизвестное действие.");
}
