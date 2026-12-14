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
      <span className="raffle-go">Подробнее <ArrowRight size={16} aria-hidden="true" /></span>
    </Link>))}</div>;
}

// Билеты покупателя на странице розыгрыша. Записываться не нужно: билет даёт оплаченный заказ.
export function RaffleEntry({ raffle: r }) {
  const [me, setMe] = useState(null), [ph, setPh] = useState(null);
  const load = useCallback(async () => { const { ok, data } = await api(`/api/raffles/${r.slug}`); setMe(ok ? data : { error: data.error || "Не получилось загрузить" }); }, [r.slug]);
  useEffect(() => { setPh(phase(r)); load(); }, [r, load]);
  if (!me || !ph) return <div className="raffle-box"><div className="skeleton" aria-busy="true">Проверяем ваши заказы…</div></div>;
  if (me.error) return <div className="raffle-box"><p>{me.error}</p><button type="button" className="mini-btn" onClick={load}>Повторить</button></div>;

  if (ph === "canceled") return null;
  if (ph === "done") {
    if (me.won?.length) return <div className="raffle-box won"><h2><Trophy size={20} aria-hidden="true" /> Вы выиграли!</h2><p>Выиграл ваш билет №{me.won.join(", №")}. Мы свяжемся с вами по email или в Telegram, чтобы передать приз.</p></div>;
    return me.numbers?.length ? <div className="raffle-box"><h2>Ваши билеты</h2><p>В этот раз они не выиграли. Спасибо, что участвовали!</p><Numbers list={me.numbers} /></div> : null;
  }
  if (ph === "soon") return <div className="raffle-box"><h2>Скоро начнётся</h2><p>С {ruDay(r.from)} билеты получат оплаченные заказы. Записываться не нужно.</p></div>;
  if (!me.known) return <div className="raffle-box"><h2>Участие автоматическое</h2><p>Билет получает каждый подходящий оплаченный заказ. Войдите в кабинет — покажем, сколько билетов уже есть у вас.</p>
    <div className="actions"><Link href="/account" className="button button-dark">Войти в кабинет</Link><Link href="/#catalog" className="button button-outline">В каталог</Link></div></div>;
  return (
    <div className={"raffle-box" + (me.tickets ? " on" : "")}><h2>{me.tickets ? <><Check size={20} aria-hidden="true" /> Вы участвуете</> : "Билетов пока нет"}</h2>
      <p className="raffle-count"><Ticket size={18} aria-hidden="true" /> {me.tickets ? <>У вас <b>{tickets(me.tickets)}</b></> : "Подходящих заказов пока нет"}</p>
      <p>{me.tickets ? "" : "Билет появится сам после оплаты заказа, подходящего под условия. "}{ph === "open" ? "Новые заказы учитываются сами." : "Срок заказов уже закончился."} Номера билетов появятся вместе с итогами, {ruDay(r.drawAt)}.</p>
    </div>);
}
const Numbers = ({ list }) => <div className="raffle-nums">{list.slice(0, 60).map(n => <span key={n}>№{n}</span>)}{list.length > 60 && <span>и ещё {list.length - 60}</span>}</div>;
