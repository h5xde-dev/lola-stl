import Link from "next/link";
import { getRaffles } from "@/lib/server/repo";
import { phase, ruDay } from "@/lib/raffle";

export const dynamic = "force-dynamic";
const DESC = "Розыгрыши среди покупателей lola.stl: условия, сроки и номера выигравших билетов.";
export const metadata = { title: "Розыгрыши", description: DESC, alternates: { canonical: "/raffles" }, openGraph: { title: "Розыгрыши", description: DESC, url: "/raffles" } };
const PH = r => ({ soon: `Начнётся ${ruDay(r.from)}`, open: `Идёт до ${ruDay(r.to)}`, wait: `Итоги ${ruDay(r.drawAt)}`, done: "Завершён, итоги опубликованы", canceled: "Отменён" }[phase(r)]);

export default async function Page() {
  const list = (await getRaffles()).filter(r => r.status !== "draft");
  return (
    <div className="inner-page">
      <div className="page-title"><span className="eyebrow">Для покупателей</span><h1>Розыгрыши</h1></div>
      {list.length ? <div className="raffle-cards">{list.map(r => (
        <Link key={r.slug} href={`/raffles/${r.slug}`} className="raffle-card"><span className="raffle-txt"><small>{PH(r)}</small><b>{r.title}</b><span>{r.prize}</span></span></Link>))}</div>
        : <div className="empty-state">Сейчас розыгрышей нет. <Link href="/#catalog">В каталог</Link></div>}
    </div>
  );
}
