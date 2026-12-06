// Выгрузка аналитики в Excel: те же цифры, что на странице, плюс полные списки моделей, покупателей и заказов
import { buildXlsx } from "./xlsx.js";

const DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const STATUS = { paid: "оплачен", review: "оплачен, на проверке", revoked: "доступ закрыт", refunded: "возврат", canceled: "не оплачен (отменён)", pending: "ждёт оплаты" };
const pct = (a, b) => (b ? (a - b) / b : "");

export async function analyticsXlsx(a) {
  const k = a.kpi, p = a.prev || {}, f = a.full;
  const kp = (name, key, fmt = "int") => [name, k[key], a.prev ? p[key] : "", a.prev ? pct(k[key], p[key]) : "", fmt];
  const summary = [
    kp("Выручка", "revenue", "money"), kp("Оплаченные заказы", "orders"), kp("Средний чек", "avg", "money"),
    kp("Продано моделей", "items"), kp("Из них подарком (акции)", "gifts"), kp("Моделей в заказе, в среднем", "perOrder", "num"),
    kp("Скидки по промокодам и акциям", "discounts", "money"),
    kp("Покупатели", "customers"), kp("Новые покупатели", "newCustomers"), kp("Повторные покупатели", "returning"),
    ["Купили больше одного раза за период", k.repeat, "", "", "int"],
    kp("Выручка на покупателя", "perCustomer", "money"),
    kp("Оформляли заказ, человек", "people"), kp("Из них оплатили", "payers"), kp("Доля оплативших", "conversion", "pct"),
    kp("Не дошли до оплаты, человек", "lostPeople"), kp("Сумма их заказов", "lostSum", "money"),
    kp("Бесплатные заказы", "freeOrders"), kp("Бесплатных моделей взяли", "freeItems"),
    ["Скачано моделей (без повторов)", a.downloadsUnique, "", "", "int"], ["Нажатий «Скачать»", a.downloads, "", "", "int"],
  ];
  const range = `Период: ${a.period.fromKey.split("-").reverse().join(".")} — ${a.period.toKey.split("-").reverse().join(".")}, московское время`;
  const unitName = { day: "День", week: "Неделя с", month: "Месяц" }[a.period.unit];
  const heatRows = a.heat.map((row, i) => [DAYS[i], ...row, row.reduce((s, x) => s + x, 0)]);
  return buildXlsx([
    { name: "Сводка", note: range, cols: [{ title: "Показатель", width: 38 }, { title: "Значение", width: 16 }, { title: "Прошлый период", width: 16 }, { title: "Изменение", width: 12, fmt: "pct" }],
      rows: summary.map(([n, v, pv, d, fmt]) => [n, { v, fmt }, { v: pv, fmt }, d]) },
    { name: "По периодам", note: range, cols: [{ title: unitName, width: 12, fmt: a.period.unit === "month" ? "text" : "date" }, { title: "Заказы", fmt: "int" }, { title: "Выручка", width: 14, fmt: "money" },
      { title: "Моделей", fmt: "int" }, { title: "Скидки", width: 12, fmt: "money" }, { title: "Новые покупатели", fmt: "int" }, { title: "Бесплатные заказы", fmt: "int" }],
      rows: a.series.map(x => [a.period.unit === "month" ? x.key : x.key + "T00:00:00+03:00", x.orders, x.revenue, x.items, x.discount, x.newCustomers, x.free]) },
    { name: "Модели", note: range, cols: [{ title: "Модель", width: 34 }, { title: "Категория", width: 22 }, { title: "Продано, шт.", fmt: "int" }, { title: "За деньги", fmt: "int" }, { title: "Подарком", fmt: "int" },
      { title: "Выручка", width: 14, fmt: "money" }, { title: "Скачали (заказов)", width: 18, fmt: "int" }, { title: "Нажатий «Скачать»", width: 18, fmt: "int" }, { title: "Адрес", width: 40 }],
      rows: f.models.map(m => [m.name, m.category, m.count, m.paidCount, m.gifts, m.revenue, m.downloads, m.clicks, m.slug ? "/models/" + m.slug : ""]) },
    { name: "Бесплатные модели", note: range, cols: [{ title: "Модель", width: 34 }, { title: "Категория", width: 22 }, { title: "Взяли, раз", fmt: "int" }, { title: "Скачали (заказов)", width: 18, fmt: "int" }, { title: "Адрес", width: 40 }],
      rows: f.free.map(m => [m.name, m.category, m.count, m.downloads, m.slug ? "/models/" + m.slug : ""]) },
    { name: "Категории", note: range, cols: [{ title: "Категория", width: 26 }, { title: "Продано, шт.", fmt: "int" }, { title: "Подарком", fmt: "int" }, { title: "Заказов", fmt: "int" }, { title: "Выручка", width: 14, fmt: "money" }],
      rows: a.categories.map(c => [c.name, c.count, c.gifts, c.orders, c.revenue]) },
    { name: "Покупатели", note: range + ". Только покупки за деньги.", cols: [{ title: "Почта", width: 32 }, { title: "Telegram", width: 18 }, { title: "Заказов", fmt: "int" }, { title: "Моделей", fmt: "int" },
      { title: "Сумма", width: 14, fmt: "money" }, { title: "Первая покупка", width: 17, fmt: "datetime" }, { title: "Последняя в периоде", width: 19, fmt: "datetime" }, { title: "Новый", width: 8 }],
      rows: f.buyers.map(b => [b.email, b.tg, b.orders, b.items, b.revenue, b.first, b.last, b.isNew ? "да" : ""]) },
    { name: "Заказы", note: range + ". Оформленные или оплаченные в периоде, без тестовых.", cols: [{ title: "Заказ", width: 9 }, { title: "Оформлен", width: 17, fmt: "datetime" }, { title: "Оплачен", width: 17, fmt: "datetime" },
      { title: "Статус", width: 20 }, { title: "Тип", width: 11 }, { title: "Канал", width: 10 }, { title: "Способ оплаты", width: 17 }, { title: "Почта", width: 30 }, { title: "Telegram", width: 16 },
      { title: "Моделей", fmt: "int" }, { title: "Подарком", fmt: "int" }, { title: "Сумма", width: 12, fmt: "money" }, { title: "Скидка", width: 11, fmt: "money" }, { title: "Промокод / акция", width: 18 }, { title: "Модели", width: 60 }],
      rows: f.orders.map(o => [o.code, o.created, o.paid, STATUS[o.status] || o.status, o.kind, o.channel, o.method, o.email, o.tg, o.items, o.gifts, o.total, o.discount, o.promo, o.models]) },
    { name: "Промокоды и скидки", note: range, cols: [{ title: "Скидка", width: 26 }, { title: "Заказов", fmt: "int" }, { title: "Скидка всего", width: 14, fmt: "money" }, { title: "Выручка", width: 14, fmt: "money" }],
      rows: a.discounts.map(d => [d.name, d.orders, d.discount, d.revenue]) },
    { name: "Каналы и оплата", note: range, cols: [{ title: "Разрез", width: 16 }, { title: "Название", width: 22 }, { title: "Заказов", fmt: "int" }, { title: "Выручка", width: 14, fmt: "money" }, { title: "Средний чек", width: 13, fmt: "money" }],
      rows: [...a.channels.map(c => ["Канал", c.name, c.orders, c.revenue, c.avg]), ...a.methods.map(c => ["Способ оплаты", c.name, c.orders, c.revenue, c.avg])] },
    { name: "Размер заказа", note: range, cols: [{ title: "Моделей в заказе", width: 18 }, { title: "Заказов", fmt: "int" }, { title: "Выручка", width: 14, fmt: "money" }],
      rows: a.baskets.map(b => [b.name, b.orders, b.revenue]) },
    { name: "Когда покупают", note: range + ". Оплаченные заказы по дню недели и часу (Москва).",
      cols: [{ title: "День", width: 6 }, ...Array.from({ length: 24 }, (_, h) => ({ title: String(h).padStart(2, "0"), width: 5, fmt: "int" })), { title: "Всего", width: 8, fmt: "int" }], rows: heatRows },
  ]);
}
