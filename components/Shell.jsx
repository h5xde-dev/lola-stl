"use client";
import { companyLine } from "@/lib/content";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, Menu, ShoppingBag, Sparkles, UserRound, X } from "lucide-react";
import { useServerQuote, useStore } from "./Store";
import Effects from "./Effects";
import TelegramBridge from "./TelegramBridge";
import PayLogos from "./PayLogos";
import CookieNote from "./CookieNote";
import { fmtDay, models, rub } from "@/lib/format";
import { categoryHref } from "@/lib/models";


export function Brand({ sub = "STL-МОДЕЛИ ДЛЯ ПЕЧАТИ", href = "/" }) {
  return (
    <Link href={href} className="brand" aria-label="lola.stl — на главную">
      <span className="brand-mark" aria-hidden="true">L</span>
      <span>lola<span className="brand-dot">.stl</span>{sub && <small>{sub}</small>}</span>
    </Link>
  );
}

function ProtoBar({ demo }) {
  const { s, set, reset } = useStore();
  if (!demo) return null;
  return (
    <div className="proto">
      <div className="wrap proto-in">
        <span className="proto-label">Прототип</span>
        <div className="seg" role="group" aria-label="Вид магазина">
          {[["site", "Сайт"], ["tg", "Telegram Mini App"]].map(([k, t]) => (
            <button key={k} type="button" aria-pressed={s.mode === k} onClick={() => set({ mode: k })}>{t}</button>
          ))}
        </div>
        <Link href="/admin" className="link-btn" style={{ color: "var(--ink)", fontWeight: 700 }}>Открыть админку</Link>
        <button type="button" className="link-btn" onClick={reset}>Очистить корзину</button>
        <span className="proto-note">Акцию «1+1» включают в админке. Без ключей эквайринга оплата тестовая.</span>
      </div>
    </div>
  );
}

function Announcement() {
  const { s, promo } = useStore();
  return promo
    ? <div className="announcement promo" data-nosnippet><Sparkles size={14} aria-hidden="true" /> Акция «1+1»: к каждой оплаченной модели одна в подарок <span className="dim">—</span> <span className="tail">до {fmtDay(s.promoEnd)}</span></div>
    : <div className="announcement" data-nosnippet><Sparkles size={14} aria-hidden="true" /> Модели для тех, кто любит создавать <span className="dim">—</span> <span className="tail">файлы сразу после оплаты</span></div>;
}


function Header() {
  const { s, set, cats } = useStore();
  const Q = useServerQuote();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const home = path === "/";
  const menu = cats.filter(c => c.inMenu && s.models.some(m => m.category === c.id && !m.hidden && !m.deleted));
  // Когда пункты меню не помещаются в строку (много категорий, узкое окно), шапка переходит на меню «☰»,
  // иначе корзина уезжает за край экрана. Ширина меню меряется в обычном виде и запоминается.
  const inRef = useRef(null), need = useRef(0);
  const [compact, setCompact] = useState(false);
  const menuKey = menu.map(c => c.name).join("|") + s.hasArticles + s.models.some(m => m.free && !m.hidden && !m.deleted);
  useLayoutEffect(() => { need.current = 0; setCompact(false); }, [menuKey]);
  useLayoutEffect(() => {
    const el = inRef.current;
    if (!el) return;
    const check = () => {
      const cs = getComputedStyle(el), gap = parseFloat(cs.columnGap) || 0;
      const avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (!compact) {
        const kids = [...el.children].filter(k => getComputedStyle(k).display !== "none" && !k.classList.contains("mobile-menu"));
        need.current = kids.reduce((a, k) => a + Math.max(k.scrollWidth, k.offsetWidth), 0) + gap * Math.max(0, kids.length - 1);
      }
      const next = need.current > avail + 1;
      if (next !== compact) { setCompact(next); setOpen(false); }
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [compact, menuKey]);
  return (
    <header className={"site-header site-only" + (compact ? " compact" : "")}>
      <div className="wrap header-in" ref={inRef}>
        <button type="button" className="icon-btn mobile-menu" aria-label={open ? "Закрыть меню" : "Открыть меню"} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={20} /> : <Menu size={20} />}</button>
        <Brand />
        <nav className={open ? "main-nav nav-open" : "main-nav"} aria-label="Основная навигация">
          <Link href="/#catalog" aria-current={home && s.filter === "all" ? "page" : undefined} onClick={() => { set({ filter: "all", q: "" }); setOpen(false); }}>Каталог</Link>
          {menu.map(c => (
            <Link key={c.id} href={categoryHref(c)} aria-current={path === `/category/${c.slug}` ? "page" : undefined} onClick={() => setOpen(false)}>{c.name}</Link>
          ))}
          <Link href="/#catalog" aria-current={home && s.filter === "new" ? "page" : undefined} onClick={() => { set({ filter: "new", q: "" }); setOpen(false); }}>Новинки</Link>
          {s.models.some(m => m.free && !m.hidden && !m.deleted) && <Link href="/free" aria-current={path === "/free" ? "page" : undefined} onClick={() => setOpen(false)}>Бесплатно</Link>}
          {s.hasArticles && <Link href="/blog" aria-current={path.startsWith("/blog") ? "page" : undefined} onClick={() => setOpen(false)}>Статьи</Link>}
          <Link href="/account" className="nav-account" aria-current={path === "/account" ? "page" : undefined} onClick={() => setOpen(false)}>Личный кабинет</Link>
        </nav>
        <div className="header-actions">
          <Link href="/account" className="header-link" aria-current={path === "/account" ? "page" : undefined}>Личный кабинет</Link>
          <Link href="/account" className="icon-btn account-icon" aria-label="Личный кабинет" aria-current={path === "/account" ? "page" : undefined}><UserRound size={20} aria-hidden="true" /></Link>
          <Link href="/cart" className="bag-link" aria-label={`Корзина: ${models(Q.count)}${Q.count ? ", " + rub(Q.total) : ""}`}>
            <ShoppingBag size={19} aria-hidden="true" /><span>Корзина</span><b className={Q.count ? "on" : ""}>{Q.count}</b>
            {Q.count > 0 && <span className="sum">{rub(Q.total)}</span>}
          </Link>
        </div>
      </div>
    </header>
  );
}

function TgMainButton() {
  const Q = useServerQuote();
  const path = usePathname(), router = useRouter();
  let label = null, go = null;
  if (!Q.count) return null;
  if (path === "/" || path.startsWith("/models/")) { label = `Корзина · ${models(Q.count)} · ${rub(Q.total)}`; go = () => router.push("/cart"); }
  else if (path === "/cart") { label = `Оформить · ${rub(Q.total)}`; go = () => router.push("/checkout"); }
  else if (path === "/checkout") { label = `Оплатить ${rub(Q.total)}`; go = () => document.getElementById("coForm")?.requestSubmit(); }
  if (!label) return null;
  return <div className="tg-main tg-only"><button type="button" className="button button-dark full" onClick={go}>{label}</button></div>;
}

export default function Shell({ children, demo = true }) {
  const { s, toast, toastMsg } = useStore();
  const path = usePathname(), router = useRouter();
  const adm = path.startsWith("/admin");
  const cls = [s.mode === "tg" && !adm ? "tg" : "", adm ? "is-admin" : ""].join(" ").trim();
  // Сколько страниц сайта открыто в этой вкладке: по нему кнопка «Назад» на странице модели решает,
  // вернуться в историю или открыть каталог (если пришли по прямой ссылке).
  useEffect(() => { try { sessionStorage.setItem("lola-nav", String(+(sessionStorage.getItem("lola-nav") || 0) + 1)); } catch {} }, [path]);

  return (
    <div className={cls}>
      {!adm && <Effects />}
      <TelegramBridge />
      <ProtoBar demo={demo} />
      <div className="stage">
        <div className="shell">
          {!adm && <div className="site-only"><Announcement /></div>}
          <Header />
          <div className="tg-head tg-only">
            {path === "/"
              ? <button type="button" className="tg-x" onClick={() => toast("В Telegram эта кнопка закрывает мини-приложение.")}>Закрыть</button>
              : <button type="button" className="tg-x tg-back" onClick={() => (history.length > 1 ? router.back() : router.push("/"))}><ChevronLeft size={18} aria-hidden="true" />Назад</button>}
            <div className="tg-title"><b>lola.stl</b><small>мини-приложение</small></div>
            <Link href="/account" className="tg-x">Покупки</Link>
          </div>
          <main>{children}</main>
          <footer className="site-footer site-only" data-nosnippet>
            <div className="wrap footer-in">
              <Brand sub="" />
              <p>Файлы, которые превращаются в вещи.</p>
              <div className="footer-links"><Link href="/">Каталог</Link>{s.hasArticles && <Link href="/blog">Статьи</Link>}{s.raffles?.length > 0 && <Link href="/raffles">Розыгрыши</Link>}<Link href="/account">Личный кабинет</Link><Link href="/contacts">Контакты</Link></div>
              <nav className="footer-legal" aria-label="Документы">
                <Link href="/offer">Оферта и лицензия</Link><Link href="/privacy">Политика конфиденциальности</Link><Link href="/payment">Оплата и безопасность</Link><Link href="/delivery">Получение заказа</Link><Link href="/refund">Возврат</Link>
              </nav>
              <PayLogos small />
              <small className="footer-req">© {new Date().getFullYear()} lola.stl{companyLine(s.company || {}) ? " · " + companyLine(s.company || {}) : ""}{s.company?.email ? " · " + s.company.email : ""}{s.company?.phone ? " · " + s.company.phone : ""}</small>
            </div>
          </footer>
          {!adm && <TgMainButton />}
          {!adm && <CookieNote />}
        </div>
      </div>
      <div className={"toast" + (toastMsg.on ? " on" : "")} role="status" aria-live="polite">{toastMsg.text}</div>
    </div>
  );
}
