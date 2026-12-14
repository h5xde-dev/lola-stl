import test from "node:test";
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { cleanRaffle, makeTickets, phase, pickWinners, qualifies, ticketCount, dayStart, dayEnd } from "./raffle.js";

const R = { status: "active", from: "2026-12-01", to: "2026-12-10", drawAt: "2026-12-11", rule: "order", step: 500, minTotal: 0, winners: 1 };
const o = (c, total, x = {}) => ({ customer_id: c, total, status: "paid", paid_at: "2026-12-05T10:00:00Z", test: false, ...x });

test("границы срока — по Москве, последний день входит целиком", () => {
  assert.ok(qualifies(R, o(1, 400, { paid_at: "2026-11-30T21:00:00Z" })));
  assert.ok(!qualifies(R, o(1, 400, { paid_at: "2026-11-30T20:59:59Z" })));
  assert.ok(qualifies(R, o(1, 400, { paid_at: "2026-12-10T20:59:59Z" })));
  assert.ok(!qualifies(R, o(1, 400, { paid_at: "2026-12-10T21:00:00Z" })));
});
test("тестовые, бесплатные, возвращённые и неоплаченные заказы билетов не дают", () => {
  for (const x of [{ test: true }, { total: 0 }, { status: "refunded" }, { status: "revoked" }, { status: "canceled", paid_at: null }]) assert.equal(ticketCount(R, [o(1, 400, x)]), 0);
});
test("правила начисления билетов", () => {
  const list = [o(1, 400), o(1, 700), o(1, 90)];
  assert.equal(ticketCount(R, list), 3);
  assert.equal(ticketCount({ ...R, minTotal: 400 }, list), 2);
  assert.equal(ticketCount({ ...R, rule: "buyer" }, list), 1);
  assert.equal(ticketCount({ ...R, rule: "sum" }, list), 2); // 1190 / 500
  assert.equal(ticketCount({ ...R, rule: "sum" }, [o(1, 300)]), 0);
});
test("номера билетов идут по порядку участников, чужие заказы не считаются", () => {
  assert.deepEqual(makeTickets(R, [{ customer_id: 2 }, { customer_id: 1 }], [o(1, 400), o(2, 400), o(2, 500), o(3, 900)]), [{ n: 1, c: 2 }, { n: 2, c: 2 }, { n: 3, c: 1 }]);
});
test("один человек — один приз, исключённые не выигрывают, призов не больше участников", () => {
  const t = [1, 1, 1, 2, 3].map((c, i) => ({ n: i + 1, c }));
  for (let i = 0; i < 200; i++) {
    const w = pickWinners(t, 5, randomInt, [2]);
    assert.deepEqual(w.map(x => x.c).sort(), [1, 3]);
  }
  assert.deepEqual(pickWinners([], 1, randomInt), []);
});
test("шанс пропорционален числу билетов", () => {
  const t = [1, 1, 1, 2].map((c, i) => ({ n: i + 1, c }));
  let a = 0; const N = 20000;
  for (let i = 0; i < N; i++) if (pickWinners(t, 1, randomInt)[0].c === 1) a++;
  assert.ok(Math.abs(a / N - .75) < .02, String(a / N));
});
test("этапы и проверка полей", () => {
  assert.equal(phase(R, dayStart(R.from) - 1), "soon");
  assert.equal(phase(R, dayEnd(R.to) - 1), "open");
  assert.equal(phase(R, dayEnd(R.to)), "wait");
  assert.equal(phase({ ...R, status: "drawn" }), "done");
  const ok = { title: "А", prize: "Б", from: "2026-12-01", to: "2026-12-10", drawAt: "2026-12-11" };
  assert.equal(cleanRaffle(ok).data.winners, 1);
  assert.ok(cleanRaffle({ ...ok, drawAt: "2026-12-10" }).error);
  assert.ok(cleanRaffle({ ...ok, from: "2026-12-11" }).error);
  assert.ok(cleanRaffle({ ...ok, title: "" }).error);
});
