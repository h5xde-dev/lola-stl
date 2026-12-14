import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RaffleEntry } from "@/components/Raffle";
import { publicRaffle } from "@/lib/server/raffles";
import { Markdown } from "@/lib/md";
import { plural } from "@/lib/format";
import { phase, ruDay } from "@/lib/raffle";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }) {
  const r = await publicRaffle((await params).slug);
  if (!r) return { title: "Розыгрыш", robots: { index: false, follow: false } };
  const description = `Приз: ${r.prize}. Участвуют покупатели lola.stl с ${ruDay(r.from)} по ${ruDay(r.to)}.`;
  return { title: r.title, description, alternates: { canonical: `/raffles/${r.slug}` }, openGraph: { title: r.title, description, url: `/raffles/${r.slug}`, ...(r.cover ? { images: [r.cover] } : {}) } };
}

export default async function Page({ params }) {
  const r = await publicRaffle((await params).slug);
  if (!r) notFound();
  const ph = phase(r);
  return (
    <div className="inner-page raffle-page">
      <nav className="breadcrumbs" aria-label="Навигация"><Link href="/">Каталог</Link><span aria-hidden="true">/</span><Link href="/raffles">Розыгрыши</Link><span aria-hidden="true">/</span><span aria-current="page">{r.title}</span></nav>
      <div className="page-title"><span className="eyebrow">Розыгрыш среди покупателей</span><h1>{r.title}</h1><p>Приз: <b>{r.prize}</b></p></div>
      {ph === "canceled" && <div className="empty-state">Розыгрыш отменён.</div>}
      {r.result && <section className="raffle-box won"><h2>{r.result.winners.length > 1 ? "Выигравшие билеты" : "Выигравший билет"}</h2>
        <div className="raffle-nums big">{r.result.winners.map(n => <span key={n}>№{n}</span>)}</div>
        <p>Всего билетов: {r.result.count}, участников: {r.participants}.{r.result.replaced.length > 0 && ` Приз разыгран заново вместо ${r.result.replaced.length > 1 ? "билетов" : "билета"} №${r.result.replaced.join(", №")}.`}</p></section>}
      <div className="raffle-cols">
        <div>
          {r.cover && <Image src={r.cover} alt={r.title} width={900} height={600} className="raffle-cover" priority />}
          {r.desc && <div className="article-body"><Markdown src={r.desc} /></div>}
          <section className="raffle-terms"><h2>Условия</h2><ul>{r.terms.map(t => <li key={t}>{t}</li>)}</ul></section>
        </div>
        <aside>
          <dl className="raffle-dates"><div><dt>Покупки</dt><dd>{ruDay(r.from)} — {ruDay(r.to)}</dd></div><div><dt>Итоги</dt><dd>{ruDay(r.drawAt)}</dd></div>
            {!r.result && r.participants > 0 && <div><dt>Участвуют</dt><dd>{r.participants} {plural(r.participants, ["человек", "человека", "человек"])}</dd></div>}</dl>
          <RaffleEntry raffle={{ slug: r.slug, status: r.status, from: r.from, to: r.to, drawAt: r.drawAt }} />
        </aside>
      </div>
    </div>
  );
}
