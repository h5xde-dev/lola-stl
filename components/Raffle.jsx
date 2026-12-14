"use client";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Check, Gift, Ticket, Trophy } from "lucide-react";
import { api, useStore } from "./Store";
import { phase, ruDay, tickets } from "@/lib/raffle";

// Плашки идущих розыгрышей — на главной и в кабинете. Этап зависит от времени, поэтому рисуем после загрузки страницы.
export function RaffleCards() {
  const { s } = useStore();
  const [now, setNow] = useState(0);
  useEffect(() => { setNow(Date.now()); }, []);
  const list = now ? (s.raffles || []).map(r => ({ ...r, ph: phase(r, now) })).filter(r => r.ph !== "soon") : [];
  if (!list.length) return null;
  return <div className="raffle-cards">{list.map(r => (
    <Link key={r.slug} href={`/raffles/${r.slug}`} className="raffle-card">
      {r.cover ? <Image src={r.cover} alt="" width={64} height={64} className="raffle-thumb" /> : <span className="raffle-ico" aria-hidden="true"><Gift size={22} /></span>}
      <span className="raffle-txt"><small>{r.ph === "done" ? "Итоги розыгрыша" : "Розыгрыш среди покупателей"}</small><b>{r.title}</b>
        <span>{r.ph === "open" ? `${r.prize} · участие до ${ruDay(r.to)}` : r.ph === "wait" ? `${r.prize} · итоги ${ruDay(r.drawAt)}` : "Номера выигравших билетов опубликованы"}</span></span>
      <span className="raffle-go">{r.ph === "open" ? "Участвовать" : "Подробнее"} <ArrowRight size={16} aria-hidden="true" /></span>
    </Link>))}</div>;
}

// Участие на странице розыгрыша: вход, согласие, билеты, номера после итогов
export function RaffleEntry({ raffle: r }) {
  const { toast } = useStore();
  const [me, setMe] = useState(null), [agree, setAgree] = useState(false), [busy, setBusy] = useState(false), [leave, setLeave] = useState(false);
  const [ph, setPh] = useState(null);
  const load = useCallback(async () => { const { ok, data } = await api(`/api/raffles/${r.slug}`); setMe(ok ? data : { error: data.error || "Не получилось загрузить" }); }, [r.slug]);
  useEffect(() => { setPh(phase(r)); load(); }, [r, load]);
  const post = async b => {
    setBusy(true);
    const { ok, data } = await api(`/api/raffles/${r.slug}`, { method: "POST", body: JSON.stringify(b) });
    setBusy(false); setLeave(false);
    if (!ok) { toast(data.error || "Не получилось. Попробуйте ещё раз."); return; }
    setMe(data); setAgree(false);
    toast(b.leave ? "Вы больше не участвуете" : "Вы участвуете в розыгрыше");
  };
  if (!me || !ph) return <div className="raffle-box"><div className="skeleton" aria-busy="true">Проверяем ваше участие…</div></div>;
  if (me.error) return <div className="raffle-box"><p>{me.error}</p><button type="button" className="mini-btn" onClick={load}>Повторить</button></div>;

  if (ph === "canceled") return null;
  if (ph === "done") {
    if (me.won?.length) return <div className="raffle-box won"><h2><Trophy size={20} aria-hidden="true" /> Вы выиграли!</h2><p>Выиграл ваш билет №{me.won.join(", №")}. Мы свяжемся с вами по email или в Telegram, чтобы передать приз.</p></div>;
    return me.numbers?.length ? <div className="raffle-box"><h2>Ваши билеты</h2><p>В этот раз они не выиграли. Спасибо, что участвовали!</p><Numbers list={me.numbers} /></div> : null;
  }
  if (ph === "soon") return <div className="raffle-box"><h2>Скоро начнётся</h2><p>Участвовать можно будет с {ruDay(r.from)}.</p></div>;
  if (me.entered) return (
    <div className="raffle-box on"><h2><Check size={20} aria-hidden="true" /> Вы участвуете</h2>
      <p className="raffle-count"><Ticket size={18} aria-hidden="true" /> {me.tickets ? <>У вас <b>{tickets(me.tickets)}</b></> : "Билетов пока нет"}</p>
      <p>{me.tickets ? "" : "Билет появится после оплаты заказа, подходящего под условия. "}{ph === "open" ? "Новые заказы учитываются сами." : "Приём заказов закончен."} Номера билетов появятся вместе с итогами, {ruDay(r.drawAt)}.</p>
      {leave ? <div className="actions"><button type="button" className="mini-btn" disabled={busy} onClick={() => post({ leave: true })}>Да, отказаться</button><button type="button" className="mini-btn" onClick={() => setLeave(false)}>Остаться</button></div>
        : <button type="button" className="raffle-leave" onClick={() => setLeave(true)}>Отказаться от участия</button>}
    </div>);
  if (ph === "wait") return <div className="raffle-box"><h2>Приём участников закончен</h2><p>Итоги появятся на этой странице {ruDay(r.drawAt)}.</p></div>;
  if (!me.known) return <div className="raffle-box"><h2>Участвуют покупатели</h2><p>Войдите в личный кабинет — тогда мы найдём ваши заказы. Если ещё ничего не покупали, выберите модели в каталоге.</p>
    <div className="actions"><Link href="/account" className="button button-dark">Войти в кабинет</Link><Link href="/#catalog" className="button button-outline">В каталог</Link></div></div>;
  return (
    <form className="raffle-box" onSubmit={e => { e.preventDefault(); post({ agree: true }); }}><h2>Участвовать</h2>
      <p>{me.tickets ? <>По вашим заказам уже есть <b>{tickets(me.tickets)}</b>.</> : "Подходящих заказов пока нет, но записаться можно уже сейчас: билеты появятся после оплаты."}</p>
      <label className="check"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} required />
        <span>Я принимаю условия розыгрыша и согласен(на) на обработку моего email, Telegram и данных о заказах, чтобы начислить билеты, выбрать победителя и связаться со мной. <Link href="/privacy">Политика</Link></span></label>
      <button type="submit" className="button button-dark" disabled={!agree || busy}>{busy ? "Записываем…" : "Участвовать"}</button>
    </form>);
}
const Numbers = ({ list }) => <div className="raffle-nums">{list.slice(0, 60).map(n => <span key={n}>№{n}</span>)}{list.length > 60 && <span>и ещё {list.length - 60}</span>}</div>;
