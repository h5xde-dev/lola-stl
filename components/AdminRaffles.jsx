"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Plus, Trophy } from "lucide-react";
import { api, useStore } from "./Store";
import { ImageField } from "./AdminContent";
import { plural, rub } from "@/lib/format";
import { dayStart, phase, RULES, ruDay, ruleText, tickets } from "@/lib/raffle";

const Eyebrow = () => <span className="eyebrow">Магазин · розыгрыши</span>;
const PHASES = { draft: "черновик", soon: "опубликован, ещё не начался", open: "идёт", wait: "пора подвести итоги", done: "завершён", canceled: "отменён" };
const phaseOf = r => { const p = phase(r); return p === "wait" && Date.now() < dayStart(r.drawAt) ? `ждёт итогов ${ruDay(r.drawAt)}` : PHASES[p]; };
const people = n => `${n} ${plural(n, ["участник", "участника", "участников"])}`;
const post = b => api("/api/admin/raffles", { method: "POST", body: JSON.stringify(b) });

export function AdminRaffles() {
  const [items, setItems] = useState(null), [err, setErr] = useState("");
  useEffect(() => { api("/api/admin/raffles").then(r => (r.ok ? setItems(r.data.items) : setErr(r.data.error || "Не получилось загрузить"))); }, []);
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Розыгрыши</h1></div><Link href="/admin/raffles/new" className="button button-dark"><Plus size={16} /> Новый розыгрыш</Link></div>
      <p className="panel-sub">Участвуют все, у кого есть подходящий оплаченный заказ: кнопку нажимать не нужно. Розыгрыш создаётся здесь, победителя случайно выбирает сервер.</p>
      {err ? <div className="empty-state">{err}</div> : !items ? <div className="skeleton">Загрузка…</div> : !items.length ? <div className="empty-state">Розыгрышей пока нет.</div> :
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Розыгрыш</th><th>Покупки</th><th>Состояние</th><th>Участники</th><th></th></tr></thead>
          <tbody>{items.map(r => <tr key={r.id}>
            <td><b>{r.title}</b><div className="meta">{r.prize}</div></td>
            <td>{ruDay(r.from)} — {ruDay(r.to)}</td>
            <td>{phaseOf(r)}{r.won && <div className="meta">выиграли №{r.won.join(", №")}</div>}</td>
            <td className="mono">{r.people}</td>
            <td className="r"><Link href={`/admin/raffles/${r.id}`} className="mini-btn">Открыть</Link></td>
          </tr>)}</tbody></table></div>}
    </>
  );
}

const day = (n = 0) => new Date(Date.now() + 3 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const blank = () => ({ title: "", prize: "", desc: "", cover: "", from: day(), to: day(14), drawAt: day(15), rule: "order", step: 500, minTotal: 0, winners: 1, replyDays: 7, exclude: [], status: "draft" });

export function AdminRaffle({ id }) {
  const { toast } = useStore();
  const router = useRouter();
  const isNew = id === "new";
  const [r, setR] = useState(isNew ? blank : null), [d, setD] = useState(isNew ? blank : null);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false), [ask, setAsk] = useState(null);
  const load = useCallback(async () => {
    const { ok, data } = await api(`/api/admin/raffles?id=${id}`);
    if (ok) { setR(data); setD(data); } else setErr(data.error || "Не получилось загрузить");
  }, [id]);
  useEffect(() => { if (!isNew) load(); }, [isNew, load]);
  if (!d) return <div className={err ? "empty-state" : "skeleton"}>{err || "Загрузка…"} {err && <Link href="/admin/raffles">К списку</Link>}</div>;

  const upd = patch => setD(p => ({ ...p, ...patch }));
  const locked = r.status !== "draft", closed = !["draft", "active"].includes(r.status), ph = phase(r);
  const payload = () => ({ ...d, exclude: Array.isArray(d.exclude) ? d.exclude.join(" ") : d.exclude });
  const save = async () => {
    setBusy(true); setErr("");
    const { ok, data } = await post({ id: isNew ? 0 : r.id, data: payload() });
    setBusy(false);
    if (!ok) { setErr(data.error || "Не сохранилось"); return 0; }
    return data.id;
  };
  const onSave = async () => { const n = await save(); if (!n) return; toast("Розыгрыш сохранён"); if (isNew) router.replace(`/admin/raffles/${n}`); else load(); };
  const act = async (action, extra = {}, done) => {
    setBusy(true); setErr("");
    const { ok, data } = await post({ id: r.id, action, ...extra });
    setBusy(false); setAsk(null);
    if (!ok) { setErr(data.error || "Не получилось"); toast(data.error || "Не получилось"); if (action !== "publish") load(); return; }
    toast(done(data));
    if (action === "delete") router.push("/admin/raffles"); else load();
  };
  const publish = async () => { if (await save()) await act("publish", {}, () => "Розыгрыш опубликован"); };
  const num = (k, label, hint, dis = locked) => <div className="f"><label htmlFor={"r-" + k}>{label}</label><input id={"r-" + k} type="text" inputMode="numeric" value={d[k]} disabled={dis} onChange={e => upd({ [k]: e.target.value.replace(/\D/g, "") })} />{hint && <small>{hint}</small>}</div>;
  const date = (k, label, hint) => <div className="f"><label htmlFor={"r-" + k}>{label}</label><input id={"r-" + k} type="date" value={d[k]} disabled={locked} onChange={e => upd({ [k]: e.target.value })} />{hint && <small>{hint}</small>}</div>;
  // Подтверждение действия, которое нельзя отменить
  const Confirm = ({ k, text, label, run }) => ask === k && <div className="confirm"><span>{text}</span><button type="button" className="btn danger" disabled={busy} onClick={run}>{busy ? "Подождите…" : label}</button><button type="button" className="btn" onClick={() => setAsk(null)}>Не сейчас</button></div>;
  const canDraw = r.status === "active" && ph === "wait" && Date.now() >= dayStart(r.drawAt);

  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>{r.title || "Новый розыгрыш"}</h1>{!isNew && <p className="panel-sub">{phaseOf(r)}{r.status !== "draft" && <> · <a href={`/raffles/${r.slug}`} target="_blank" rel="noopener">страница на сайте</a></>}</p>}</div>
        <Link href="/admin/raffles" className="button button-outline"><ArrowLeft size={16} /> К списку</Link></div>

      {r.result && <section className="panel"><h2>Победители</h2>
        <p className="panel-sub">На сайте видны только номера билетов. Контакты — только здесь.</p>
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Билет</th><th>Покупатель</th><th>Сообщение</th><th></th></tr></thead>
          <tbody>{r.result.winners.map((w, i) => <tr key={w.n}><td className="mono"><Trophy size={14} aria-hidden="true" /> №{w.n}</td>
            <td>{w.email || w.tg || "данные удалены"}{w.email && w.tg && <div className="meta">{w.tg}</div>}<div className="meta">{w.orders.join(", ")}</div></td>
            <td>{w.notifiedAt ? `отправлено ${new Date(w.notifiedAt).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "не отправлено"}</td>
            <td><div className="cu-actions">
              {w.c && <button type="button" className="mini-btn" disabled={busy} onClick={() => setAsk("notify" + i)}>{w.notifiedAt ? "Сообщить ещё раз" : "Сообщить о выигрыше"}</button>}
              {w.c && <button type="button" className="mini-btn" disabled={busy} onClick={() => setAsk("replace" + i)}>Разыграть заново</button>}</div></td></tr>)}</tbody></table></div>
        {r.result.winners.map((w, i) => <div key={w.n}>
          <Confirm k={"notify" + i} label="Отправить" run={() => act("notify", { place: i }, x => `Отправлено: ${[x.mailed && "письмо", x.tg && "Telegram"].filter(Boolean).join(" и ")}`)}
            text={`Отправить победителю ${w.email || w.tg} сообщение: выиграл билет №${w.n}, приз «${r.prize}», ответить за ${r.replyDays} дн.`} />
          <Confirm k={"replace" + i} label="Выбрать другого" run={() => act("replace", { place: i }, () => "Выбран другой победитель")}
            text={`Билет №${w.n} потеряет приз, вместо него случайно выберем другой. Отменить это нельзя, замена будет видна на сайте. Делайте так, если победитель отказался или не ответил за ${r.replyDays} дн.`} /></div>)}
        {r.result.winners.length < r.winners && <p className="panel-sub">Призов {r.winners}, но участников с билетами оказалось меньше.</p>}
        {r.result.replaced.length > 0 && <p className="panel-sub">Заменены: {r.result.replaced.map(w => `№${w.n}${w.email ? ` (${w.email})` : ""}`).join(", ")}.</p>}
      </section>}

      {r.status === "active" && <section className="panel"><h2>Итоги</h2>
        <p className="panel-sub">{canDraw ? `Сейчас в розыгрыше ${tickets(r.tickets)}. Нажмите кнопку — сервер случайно выберет ${r.winners} ${plural(r.winners, ["победителя", "победителей", "победителей"])}, номера сразу появятся на сайте.` : `Кнопка станет доступна ${ruDay(r.drawAt)}, как указано в условиях.`}</p>
        <div className="actions"><button type="button" className="btn primary" disabled={!canDraw || busy || !r.tickets} onClick={() => setAsk("draw")}>Подвести итоги</button>
          <button type="button" className="btn danger" style={{ marginLeft: "auto" }} disabled={busy} onClick={() => setAsk("cancel")}>Отменить розыгрыш</button></div>
        <Confirm k="draw" label="Выбрать победителей" run={() => act("draw", {}, () => "Итоги подведены")} text={`Выбрать победителей из ${tickets(r.tickets)}? Итоги подводятся один раз, результат сразу виден на сайте.`} />
        <Confirm k="cancel" label="Отменить розыгрыш" run={() => act("cancel", {}, () => "Розыгрыш отменён")} text="На странице появится «Розыгрыш отменён», вернуть его нельзя. Отмена после начала может нарушить обещание участникам." />
      </section>}

      {!isNew && r.status !== "draft" && r.status !== "canceled" && <section className="panel"><h2>Участники · {r.participants.length}</h2>
        {r.participants.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Покупатель</th><th>Заказы в зачёт</th><th>Сумма</th><th>Билеты</th></tr></thead>
          <tbody>{r.participants.slice(0, 300).map(p => <tr key={p.c}><td>{p.email || p.tg}{p.email && p.tg && <div className="meta">{p.tg}</div>}</td><td className="meta">{p.orders.join(", ") || "подходящих пока нет"}</td><td>{rub(p.sum)}</td><td className="mono">{p.tickets}</td></tr>)}</tbody></table></div>
          : <p className="panel-sub">Пока нет заказов, которые дают билеты.</p>}
        <p className="panel-sub">{people(r.participants.length)}, {tickets(r.tickets)}.</p></section>}

      <section className="panel"><h2>Что и для кого</h2>
        {locked && !closed && <p className="panel-sub">Розыгрыш опубликован: приз, сроки и правила менять нельзя, от них зависят шансы участников. Название, описание и обложку можно.</p>}
        <div className="f"><label htmlFor="r-title">Название</label><input id="r-title" type="text" value={d.title} disabled={closed} placeholder="Новогодний розыгрыш" onChange={e => upd({ title: e.target.value })} /></div>
        <div className="f"><label htmlFor="r-prize">Приз</label><input id="r-prize" type="text" value={d.prize} disabled={locked} placeholder="Набор из 10 моделей на выбор" onChange={e => upd({ prize: e.target.value })} /></div>
        <div className="f"><label htmlFor="r-desc">Описание</label><textarea id="r-desc" rows={4} value={d.desc} disabled={closed} onChange={e => upd({ desc: e.target.value })} /><small>Необязательно. Условия добавятся на страницу сами — по полям ниже.</small></div>
        {!closed && <ImageField idp="rCover" label="Обложка" value={{ src: d.cover, alt: "" }} onChange={v => upd({ cover: v?.src || "" })} hint="Необязательно. Горизонтальное фото приза." />}
      </section>
      <section className="panel"><h2>Сроки и билеты</h2>
        <div className="fgrid">{date("from", "Покупки с")}{date("to", "по", "включительно, по Москве")}{date("drawAt", "Итоги", "не раньше следующего дня")}</div>
        <div className="fgrid">
          <div className="f"><label htmlFor="r-rule">Как начислять билеты</label><select id="r-rule" value={d.rule} disabled={locked} onChange={e => upd({ rule: e.target.value })}>{Object.entries(RULES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
          {d.rule === "sum" && num("step", "Один билет за, ₽")}
          {num("minTotal", "Заказ не меньше, ₽", "0 — любая сумма, кроме бесплатных")}
        </div>
        <p className="panel-sub">{ruleText({ ...d, step: Number(d.step) || 1, minTotal: Number(d.minTotal) || 0 })}</p>
        <div className="fgrid">{num("winners", "Сколько победителей")}{num("replyDays", "Ждать ответа победителя, дней")}</div>
        <div className="f"><label htmlFor="r-ex">Кто не участвует</label><textarea id="r-ex" rows={2} value={Array.isArray(d.exclude) ? d.exclude.join("\n") : d.exclude} disabled={closed} placeholder="email через пробел или с новой строки" onChange={e => upd({ exclude: e.target.value })} /><small>Ваша почта, сотрудники, родственники. Покупатели этот список не видят.</small></div>
        {err && <p className="err" role="alert">{err}</p>}
        {!closed && <div className="actions">
          <button type="button" className={"btn" + (locked ? " primary" : "")} disabled={busy} onClick={onSave}>{locked ? "Сохранить" : "Сохранить черновик"}</button>
          {!isNew && r.status === "draft" && <button type="button" className="btn primary" disabled={busy} onClick={() => setAsk("publish")}>Опубликовать</button>}
          {!isNew && r.status === "draft" && <button type="button" className="btn danger" style={{ marginLeft: "auto" }} disabled={busy} onClick={() => setAsk("delete")}>Удалить черновик</button>}
        </div>}
        <Confirm k="publish" label="Опубликовать" run={publish} text="Розыгрыш появится на главной, в кабинетах и на своей странице. После этого приз, сроки и правила изменить нельзя." />
        <Confirm k="delete" label="Удалить" run={() => act("delete", {}, () => "Черновик удалён")} text="Удалить черновик? Вернуть его нельзя." />
      </section>
    </>
  );
}
