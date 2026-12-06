"use client";
// Разделы админки для содержимого сайта: главная, статьи, SEO и реквизиты, аналитика заказов.
// Изменения пишутся в общее состояние и сохраняются на сервер автоматически (как остальная админка).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Download, ExternalLink, ImagePlus, Plus, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { api, useStore } from "./Store";
import { listImages, uploadImage } from "./media";
import { slugify } from "@/lib/models";
import { companyMissing, DEFAULT_HOME, HOME_SECTIONS, innOk, mergeHome, ogrnipOk } from "@/lib/content";
import { Markdown, plainText } from "@/lib/md";
import { plural, rub } from "@/lib/format";
import { mergePayments, methodFor, PAY_METHODS } from "@/lib/payments";

const Eyebrow = ({ t = "Магазин · управление" }) => <span className="eyebrow">{t}</span>;
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(new Date());

// ---------- SEO-поля для модели, категории, статьи ----------
export function SeoFields({ title, desc, onChange, idp, hintTitle, hintDesc }) {
  return (
    <details className="seo-box" open={!!(title || desc)}>
      <summary>SEO: заголовок и описание для поисковиков</summary>
      <div className="f"><label htmlFor={idp + "SeoT"}>Заголовок в поиске <small className="cnt">{(title || "").length}/60</small></label>
        <input id={idp + "SeoT"} type="text" value={title || ""} placeholder={hintTitle} onChange={e => onChange({ seoTitle: e.target.value })} />
        <small>Пусто — заголовок собирается сам. Оптимально до 60 символов.</small></div>
      <div className="f"><label htmlFor={idp + "SeoD"}>Описание в поиске <small className="cnt">{(desc || "").length}/160</small></label>
        <textarea id={idp + "SeoD"} rows={3} value={desc || ""} placeholder={hintDesc} onChange={e => onChange({ seoDesc: e.target.value })} />
        <small>Пусто — берётся описание. Оптимально 120–160 символов.</small></div>
    </details>
  );
}

// ---------- картинка: загрузить новую или выбрать из загруженных ----------
function MediaPicker({ onPick, onClose }) {
  const [items, setItems] = useState(null);
  useEffect(() => { listImages().then(setItems); }, []);
  return (
    <div className="media-picker" role="dialog" aria-label="Загруженные картинки">
      <div className="media-picker-h"><b>Загруженные картинки</b><button type="button" className="mini-btn" onClick={onClose}>Закрыть</button></div>
      {!items ? <p className="panel-sub">Загружаем…</p> : !items.length ? <p className="panel-sub">Пока ничего не загружено.</p> : (
        <div className="media-grid">{items.map(i => (
          <button type="button" key={i.src} onClick={() => { onPick(i.src); onClose(); }} aria-label="Выбрать картинку"><img src={i.src} alt="" loading="lazy" /></button>
        ))}</div>
      )}
    </div>
  );
}

export function ImageField({ value, onChange, label, idp, alt = true, hint }) {
  const { toast } = useStore();
  const [busy, setBusy] = useState(false), [pick, setPick] = useState(false);
  const v = value || {};
  const up = async f => {
    if (!f) return;
    setBusy(true);
    try { onChange({ ...v, src: await uploadImage(f) }); }
    catch (e) { toast(e.message); }
    setBusy(false);
  };
  return (
    <div className="f img-field">
      <span className="lbl">{label}</span>
      <div className="img-field-row">
        <div className="img-prev">{v.src ? <img src={v.src} alt="" /> : <ImagePlus size={20} aria-hidden="true" />}</div>
        <div className="img-field-ctl">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <label className="mini-btn" htmlFor={idp + "File"}>{busy ? "Загружаем…" : v.src ? "Заменить" : "Загрузить"}</label>
            <input id={idp + "File"} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { up(e.target.files?.[0]); e.target.value = ""; }} />
            <button type="button" className="mini-btn" onClick={() => setPick(!pick)}>Из загруженных</button>
          </div>
          {alt && <input type="text" aria-label={`${label}: описание картинки`} value={v.alt || ""} placeholder="Что на фото — для поисковиков и незрячих" onChange={e => onChange({ ...v, alt: e.target.value })} />}
          {hint && <small>{hint}</small>}
        </div>
      </div>
      {pick && <MediaPicker onPick={src => onChange({ ...v, src })} onClose={() => setPick(false)} />}
    </div>
  );
}

// ---------- главная ----------
export function AdminHome() {
  const { s, set, toast } = useStore();
  const h = mergeHome(s.home);
  const upd = patch => set(p => ({ home: { ...mergeHome(p.home), ...patch } }));
  const models = (s.models || []).filter(m => !m.deleted);
  const txt = (k, label, ph, area) => (
    <div className="f"><label htmlFor={"h" + k}>{label}</label>
      {area ? <textarea id={"h" + k} rows={3} value={h[k]} placeholder={ph} onChange={e => upd({ [k]: e.target.value })} />
        : <input id={"h" + k} type="text" value={h[k]} placeholder={ph} onChange={e => upd({ [k]: e.target.value })} />}</div>
  );
  const g = h.gallery;
  const setG = list => upd({ gallery: list });
  const move = (i, d) => { const l = [...g], j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; setG(l); };
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Главная страница</h1></div>
        <a href="/" target="_blank" rel="noopener" className="button button-outline"><ExternalLink size={16} /> Открыть главную</a></div>
      <p className="panel-sub">Изменения сохраняются автоматически и сразу видны на сайте. Фото уменьшаются до 2000 px и показываются посетителям в сжатом виде.</p>

      <section className="panel"><h2>Блоки на главной</h2>
        <p className="panel-sub">Выключенный блок пропадает с главной, его содержимое сохраняется — можно включить обратно.</p>
        <div className="pay-admin">
          {HOME_SECTIONS.map(([k, label]) => (
            <label key={k} className={"pay-row" + (h.sections[k] ? " on" : "")}>
              <span style={{ flex: 1, display: "grid", gap: 2 }}><b>{label}</b>{k === "works" && !h.gallery.length && <small>Фото в галерее нет — блок скрыт, пока не добавите</small>}</span>
              <span className="switch"><input type="checkbox" checked={!!h.sections[k]} onChange={e => upd({ sections: { ...h.sections, [k]: e.target.checked } })} aria-label={`Показывать: ${label}`} /><span className="track" /></span>
            </label>
          ))}
        </div>
      </section>

      <section className="panel"><h2>Первый экран</h2>
        <div className="fgrid">{txt("kicker", "Надпись над заголовком", DEFAULT_HOME.kicker)}{txt("title", "Заголовок", DEFAULT_HOME.title)}{txt("titleEm", "Вторая строка (цветная)", DEFAULT_HOME.titleEm)}</div>
        {txt("text", "Текст под заголовком", DEFAULT_HOME.text, true)}
        <div className="fgrid">{txt("note", "Подпись у аватара", DEFAULT_HOME.note)}{txt("noteSmall", "Мелкий текст", DEFAULT_HOME.noteSmall)}</div>
        <div className="fgrid">
          {["Большое фото (арка)", "Маленькое слева", "Маленькое справа"].map((l, i) => (
            <ImageField key={i} idp={"hero" + i} label={l} value={h.hero[i]}
              onChange={v => upd({ hero: h.hero.map((x, j) => (j === i ? v : x)) })} hint={i ? "Вертикальное 3:4" : "Вертикальное, примерно 3:4"} />
          ))}
        </div>
      </section>

      <section className="panel"><h2>Галерея «Из мастерской»</h2>
        {txt("galleryTitle", "Заголовок блока", DEFAULT_HOME.galleryTitle)}
        <p className="panel-sub">Плитки идут в сетке по 4 в ряд: «высокая» занимает две строки, «широкая» — две колонки. Ссылка ведёт на модель при клике.</p>
        {g.map((it, i) => (
          <div className="gal-row" key={i}>
            <ImageField idp={"g" + i} label={`Плитка ${i + 1}`} value={it} onChange={v => setG(g.map((x, j) => (j === i ? { ...x, ...v } : x)))} />
            <div className="fgrid">
              <div className="f"><label htmlFor={"gt" + i}>Метка</label><input id={"gt" + i} type="text" value={it.tag || ""} placeholder="Кашпо" onChange={e => setG(g.map((x, j) => (j === i ? { ...x, tag: e.target.value } : x)))} /></div>
              <div className="f"><label htmlFor={"gx" + i}>Подпись</label><input id={"gx" + i} type="text" value={it.text || ""} placeholder="Гранёная поверхность" onChange={e => setG(g.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} /></div>
              <div className="f"><label htmlFor={"gh" + i}>Ссылка</label>
                <select id={"gh" + i} value={it.href || ""} onChange={e => setG(g.map((x, j) => (j === i ? { ...x, href: e.target.value } : x)))}>
                  <option value="">Без ссылки</option><option value="/#catalog">Каталог</option>
                  {models.map(m => <option key={m.id} value={`/models/${m.slug}`}>{m.name}</option>)}
                  {(s.articles || []).filter(a => a.published && !a.deleted).map(a => <option key={a.id} value={`/blog/${a.slug}`}>Статья: {a.title}</option>)}
                </select></div>
              <div className="f"><label htmlFor={"gs" + i}>Размер</label>
                <select id={"gs" + i} value={it.size || ""} onChange={e => setG(g.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)))}>
                  <option value="">Обычная</option><option value="tall">Высокая</option><option value="wide">Широкая</option></select></div>
            </div>
            <div className="gal-tools">
              <button type="button" className="mini-btn" disabled={!i} onClick={() => move(i, -1)} aria-label="Выше"><ArrowUp size={14} /></button>
              <button type="button" className="mini-btn" disabled={i === g.length - 1} onClick={() => move(i, 1)} aria-label="Ниже"><ArrowDown size={14} /></button>
              <button type="button" className="mini-btn" onClick={() => { setG(g.filter((_, j) => j !== i)); toast("Плитка убрана"); }} aria-label="Удалить плитку"><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        <div className="actions">
          <button type="button" className="btn" onClick={() => setG([...g, { src: "", alt: "", tag: "", text: "", href: "", size: "" }])}><Plus size={14} /> Добавить плитку</button>
          <button type="button" className="btn" onClick={() => { upd({ gallery: DEFAULT_HOME.gallery }); toast("Галерея как была изначально"); }}>Вернуть исходную</button>
        </div>
        <small className="panel-sub">Плитки без картинки на сайте не показываются.</small>
      </section>

      <section className="panel"><h2>Блок «Как это работает»</h2>
        <ImageField idp="ed" label="Фото слева" value={h.editorial} onChange={v => upd({ editorial: v })} hint="Горизонтальное или квадратное" />
      </section>
    </>
  );
}

// ---------- SEO и реквизиты ----------
export function AdminSeo() {
  const { s, set, admin } = useStore();
  const seoRole = admin?.role === "seo";
  const seo = s.seo || {}, co = s.company || {};
  const upd = patch => set(p => ({ seo: { ...(p.seo || {}), ...patch } }));
  const updC = patch => set(p => ({ company: { ...(p.company || {}), ...patch } }));
  const f = (k, label, opts = {}) => (
    <div className="f"><label htmlFor={"seo" + k}>{label}{opts.max && <small className="cnt"> {(seo[k] || "").length}/{opts.max}</small>}</label>
      {opts.area ? <textarea id={"seo" + k} rows={3} value={seo[k] || ""} placeholder={opts.ph} onChange={e => upd({ [k]: e.target.value })} />
        : <input id={"seo" + k} type="text" value={seo[k] || ""} placeholder={opts.ph} onChange={e => upd({ [k]: e.target.value })} />}
      {opts.hint && <small>{opts.hint}</small>}</div>
  );
  const c = (k, label, ph, hint) => <div className="f"><label htmlFor={"co" + k}>{label}</label><input id={"co" + k} type="text" value={co[k] || ""} placeholder={ph} onChange={e => updC({ [k]: e.target.value })} />{hint && <small>{hint}</small>}</div>;
  const miss = companyMissing(co);
  const host = typeof location !== "undefined" ? location.host : "";
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>SEO и реквизиты</h1></div></div>
      <section className="panel"><h2>Сайт в поиске</h2>
        <div className="snippet" aria-label="Как сайт выглядит в выдаче">
          <span className="snippet-url">{host}</span>
          <b className="snippet-title">{seo.title || "Заголовок сайта"}</b>
          <span className="snippet-desc">{seo.description || "Описание сайта"}</span>
        </div>
        {f("title", "Заголовок главной", { max: 60, ph: "lola.stl — авторские STL-модели кашпо для 3D-печати" })}
        {f("description", "Описание сайта", { max: 160, area: true, ph: "Пара предложений о магазине" })}
        {f("keywords", "Ключевые слова", { ph: "STL-модели, 3D-печать, кашпо", hint: "Через запятую. Яндекс и Google почти не учитывают, но вреда нет." })}
        <ImageField idp="og" label="Картинка для соцсетей и мессенджеров" alt={false} value={{ src: seo.ogImage }} onChange={v => upd({ ogImage: v.src })}
          hint="1200 × 630 px. Пусто — рисуется автоматически с фото работ. У моделей и статей своя картинка." />
      </section>
      <section className="panel"><h2>Статьи</h2>
        {f("blogTitle", "Заголовок раздела статей", { max: 60, ph: "Статьи о 3D-печати кашпо" })}
        {f("blogDescription", "Описание раздела", { max: 160, area: true })}
      </section>
      <section className="panel"><h2>Поисковики и соцсети</h2>
        <div className="fgrid">
          {f("yandex", "Код Яндекс Вебмастера", { ph: "из мета-тега yandex-verification", hint: "Вебмастер → Права доступа → Мета-тег: только значение content." })}
          {f("google", "Код Google Search Console", { ph: "из мета-тега google-site-verification" })}
        </div>
        {f("sameAs", "Ссылки на соцсети магазина", { ph: "https://t.me/lola_stl, https://vk.com/lola_stl", hint: "Через запятую. Попадают в разметку организации — поисковики связывают их с сайтом." })}
        <p className="panel-sub">Индексация включается переменной INDEXING=on на сервере, когда будут заполнены реквизиты (документы — оферта, политика, оплата, возврат — уже на сайте).</p>
      </section>
{!seoRole && <section className="panel" id="company"><h2>Реквизиты продавца</h2>
        <p className="panel-sub">Банк проверяет их на сайте перед подключением эквайринга. Показываются в подвале, на страницах «Контакты», «Оферта», «Политика обработки данных» и в чеках.</p>
        {miss.length > 0 && <p className="err">Для эквайринга заполните: {miss.join(", ")}.</p>}
        <div className="fgrid">{c("name", "Продавец", "ИП Иванова Анна Сергеевна", "Как в выписке ЕГРИП: «ИП» и ФИО полностью")}{c("inn", "ИНН", "12 цифр", co.inn && !innOk(co.inn) ? "ИНН не проходит проверку — проверьте цифры" : "")}{c("ogrn", "ОГРНИП", "15 цифр", co.ogrn && !ogrnipOk(co.ogrn) ? "ОГРНИП не проходит проверку — проверьте цифры" : "")}</div>
        {c("address", "Адрес", "Москва, ул. Примерная, д. 1, кв. 1", "Адрес регистрации ИП из выписки ЕГРИП. Показывается на странице «Контакты» и в чеке заказа, в подвале — нет.")}
        <div className="fgrid">{c("email", "Email для покупателей", "shop@greennessx.ru")}{c("phone", "Телефон", "+7 900 000-00-00")}{c("telegram", "Telegram для связи", "@lola_stl")}</div>
        {c("hours", "Когда отвечаете", "Ежедневно с 10:00 до 20:00 по Москве, ответ в течение суток")}
      </section>}
    </>
  );
}

// ---------- статьи ----------
export function AdminArticles() {
  const { s } = useStore();
  const list = (s.articles || []).filter(a => !a.deleted).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Статьи</h1></div><Link href="/admin/articles/new" className="button button-dark"><Plus size={16} /> Новая статья</Link></div>
      <p className="panel-sub">Статьи приводят покупателей из поиска. Опубликованные видны в разделе «Статьи», в карте сайта и в меню.</p>
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Статья</th><th>Дата</th><th>Статус</th><th></th></tr></thead>
        <tbody>{list.length ? list.map(a => (
          <tr key={a.id} className={a.published ? "" : "off"}>
            <td><b>{a.title || "Без названия"}</b><div className="meta">/blog/{a.slug}</div></td>
            <td className="mono">{a.date}</td>
            <td>{a.published ? <span className="tag">опубликована</span> : "черновик"}</td>
            <td className="r"><div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
              {a.published && <a href={`/blog/${a.slug}`} target="_blank" rel="noopener" className="mini-btn">Открыть</a>}
              <Link href={`/admin/articles/${a.id}`} className="mini-btn">Изменить</Link></div></td>
          </tr>
        )) : <tr><td colSpan={4} className="meta" style={{ padding: 20 }}>Статей пока нет.</td></tr>}</tbody>
      </table></div>
    </>
  );
}

const newArticle = () => ({ id: "a" + Date.now().toString(36), slug: "", title: "", date: todayIso(), excerpt: "", cover: { src: "", alt: "" }, body: "", published: false, seoTitle: "", seoDesc: "" });

const HELP = [
  ["## Заголовок", "раздел"], ["### Подзаголовок", ""], ["**жирный**  *курсив*", ""], ["- пункт списка", "1. нумерованный"],
  ["> цитата", ""], ["[текст](/models/glubina)", "ссылка"], ["![подпись](/media/…)", "фото — кнопкой «Вставить фото»"], ["{{model:slug}}", "карточка модели с ценой"],
];

export function AdminArticleEditor({ id }) {
  const { s, set, toast } = useStore();
  const router = useRouter();
  const isNew = id === "new";
  const found = (s.articles || []).find(a => a.id === id);
  const [d, setD] = useState(() => (isNew ? newArticle() : found ? JSON.parse(JSON.stringify(found)) : null));
  const [err, setErr] = useState(""), [view, setView] = useState("edit"), [busy, setBusy] = useState(false), [confirmDel, setConfirmDel] = useState(false);
  const upd = patch => setD(p => ({ ...p, ...patch }));
  const models = (s.models || []).filter(m => !m.deleted && !m.hidden);
  const byslug = useMemo(() => Object.fromEntries(models.map(m => [m.slug, m])), [models]);
  if (!d) return <div className="empty-state">Статья не найдена. <Link href="/admin/articles">К списку статей</Link></div>;

  const insert = text => {
    const ta = document.getElementById("aBody");
    const pos = ta ? ta.selectionStart : d.body.length;
    const before = d.body.slice(0, pos), after = d.body.slice(pos);
    upd({ body: before + (before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "") + text + "\n\n" + after.replace(/^\n+/, "") });
  };
  const addPhoto = async f => {
    if (!f) return;
    setBusy(true);
    try { insert(`![${(f.name || "").replace(/\.[^.]+$/, "")}](${await uploadImage(f)})`); toast("Фото вставлено — поправьте подпись в квадратных скобках"); }
    catch (e) { toast(e.message); }
    setBusy(false);
  };
  const save = () => {
    const title = (d.title || "").trim();
    if (!title) { setErr("Укажите заголовок статьи."); document.getElementById("aTitle")?.focus(); return; }
    if (busy) { toast("Дождитесь окончания загрузки фото"); return; }
    let slug = d.slug || slugify(title);
    const taken = new Set((s.articles || []).filter(a => a.id !== d.id && !a.deleted).map(a => a.slug));
    for (let i = 2; taken.has(slug); i++) slug = slugify(title) + "-" + i;
    const next = { ...d, title, slug };
    const exists = (s.articles || []).some(a => a.id === d.id);
    set(p => ({ articles: exists ? p.articles.map(a => (a.id === d.id ? next : a)) : [next, ...(p.articles || [])] }));
    router.push("/admin/articles");
    toast(next.published ? "Статья сохранена и опубликована" : "Черновик сохранён");
  };
  const del = () => {
    set(p => ({ articles: p.articles.map(a => (a.id === d.id ? { ...a, deleted: true, published: false } : a)) }));
    router.push("/admin/articles");
    toast("Статья удалена");
  };

  return (
    <>
      <div className="adm-h"><div><Eyebrow t={`Статьи · ${isNew ? "новая" : "редактирование"}`} /><h1>{d.title || "Новая статья"}</h1></div>
        <Link href="/admin/articles" className="button button-outline"><ArrowLeft size={16} /> К списку</Link></div>
      <div className="panel">
        <div className="f"><label htmlFor="aTitle">Заголовок</label><input id="aTitle" type="text" value={d.title} placeholder="Как напечатать кашпо в режиме вазы" onChange={e => upd({ title: e.target.value })} />{err && <span className="err">{err}</span>}</div>
        <div className="fgrid">
          <div className="f"><label htmlFor="aSlug">Адрес страницы</label><input id="aSlug" type="text" value={d.slug} placeholder={slugify(d.title || "statya")} onChange={e => upd({ slug: slugify(e.target.value) })} /><small>/blog/{d.slug || slugify(d.title || "statya")}</small></div>
          <div className="f"><label htmlFor="aDate">Дата публикации</label><input id="aDate" type="date" value={d.date} onChange={e => upd({ date: e.target.value })} /></div>
        </div>
        <div className="f"><label htmlFor="aEx">Короткое описание</label><textarea id="aEx" rows={2} value={d.excerpt} placeholder="Одно-два предложения: видно в списке статей и под заголовком" onChange={e => upd({ excerpt: e.target.value })} /></div>
        <ImageField idp="aCover" label="Обложка" value={d.cover} onChange={v => upd({ cover: v })} hint="Горизонтальная, от 1200 px. Становится картинкой для соцсетей." />

        <div className="f">
          <div className="md-bar">
            <span className="lbl">Текст статьи</span>
            <div className="seg" role="group" aria-label="Режим">
              <button type="button" aria-pressed={view === "edit"} onClick={() => setView("edit")}>Текст</button>
              <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>Предпросмотр</button>
            </div>
          </div>
          {view === "edit" ? <>
            <div className="md-tools">
              <label className="mini-btn" htmlFor="aPhoto">{busy ? "Загружаем…" : "Вставить фото"}</label>
              <input id="aPhoto" type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { addPhoto(e.target.files?.[0]); e.target.value = ""; }} />
              <select aria-label="Вставить карточку модели" value="" onChange={e => { if (e.target.value) insert(`{{model:${e.target.value}}}`); }}>
                <option value="">Вставить модель…</option>
                {models.map(m => <option key={m.id} value={m.slug}>{m.name}</option>)}
              </select>
              <button type="button" className="mini-btn" onClick={() => insert("## Заголовок раздела")}>Заголовок</button>
            </div>
            <textarea id="aBody" className="md-area" rows={22} value={d.body} onChange={e => upd({ body: e.target.value })}
              placeholder={"Абзацы разделяйте пустой строкой.\n\n## Что понадобится\n\n- шёлковый PLA\n- сопло 0,6 мм"} />
            <details className="md-help"><summary>Как оформлять текст</summary>
              <dl>{HELP.map(([a, b]) => <Fragment key={a}><dt><code>{a}</code></dt><dd>{b}</dd></Fragment>)}</dl></details>
          </> : (
            <div className="article-body md-preview">
              {d.body.trim() ? <Markdown src={d.body} renderModel={slug => <span className="md-model">Карточка модели: {byslug[slug]?.name || `«${slug}» не найдена`}</span>} />
                : <p className="panel-sub">Текста пока нет.</p>}
            </div>
          )}
        </div>
        <SeoFields title={d.seoTitle} desc={d.seoDesc} onChange={upd} idp="a" hintTitle={d.title || "Заголовок статьи"} hintDesc={d.excerpt || plainText(d.body).slice(0, 150) || "Короткое описание"} />
        <div className="actions">
          <label className="check"><input type="checkbox" checked={!!d.published} onChange={e => upd({ published: e.target.checked })} /><span>Опубликовать на сайте</span></label>
        </div>
        <div className="actions">
          <button type="button" className="btn primary" onClick={save}>{d.published ? "Сохранить и опубликовать" : "Сохранить черновик"}</button>
          <Link href="/admin/articles" className="btn">Отмена</Link>
          {!isNew && <button type="button" className="btn danger" style={{ marginLeft: "auto" }} onClick={() => setConfirmDel(true)}>Удалить статью</button>}
        </div>
        {confirmDel && <div className="confirm"><span>Статья пропадёт с сайта и из админки.</span>
          <button type="button" className="btn danger" onClick={del}>Удалить</button><button type="button" className="btn" onClick={() => setConfirmDel(false)}>Оставить</button></div>}
      </div>
    </>
  );
}

// ---------- аналитика ----------
const PERIODS = [[7, "7 дней"], [30, "30 дней"], [90, "90 дней"], [365, "Год"], [0, "Всё время"]];
const pct = (a, b) => (b ? Math.round((a - b) / b * 100) : null);
const fmtKey = (k, unit) => {
  const d = new Date((unit === "month" ? k + "-01" : k) + "T12:00:00Z");
  return unit === "month" ? d.toLocaleDateString("ru-RU", { month: "short", year: "2-digit", timeZone: "UTC" })
    : d.toLocaleDateString("ru-RU", { day: "numeric", month: "short", timeZone: "UTC" });
};

function Kpi({ label, value, cur, prev, money, note }) {
  const d = prev == null ? null : pct(cur, prev);
  return (
    <div className="stat kpi">
      <span>{label}</span>
      <b>{value}</b>
      {d != null ? <small className={d > 0 ? "up" : d < 0 ? "down" : ""}>
        {d > 0 ? <TrendingUp size={13} aria-hidden="true" /> : d < 0 ? <TrendingDown size={13} aria-hidden="true" /> : null}
        {d > 0 ? "+" : ""}{d}% к прошлому периоду{money ? ` (${rub(prev)})` : ` (${prev})`}</small>
        : note ? <small>{note}</small> : null}
    </div>
  );
}

// Столбики по дням/неделям/месяцам: выручка, заказы, модели или новые покупатели. Одна серия — один цвет; значения — во всплывающей подсказке.
const METRICS = [["revenue", "Выручка"], ["orders", "Заказы"], ["items", "Модели"], ["newCustomers", "Новые покупатели"]];
function RevenueChart({ series, unit, metric = "revenue" }) {
  const [hover, setHover] = useState(null);
  const W = 760, H = 220, P = { l: 52, r: 8, t: 12, b: 26 };
  const val = x => x[metric] || 0;
  const max = Math.max(1, ...series.map(val));
  const step = metric === "revenue" ? niceStep(max) : Math.max(1, Math.round(niceStep(max)));
  const top = Math.ceil(max / step) * step;
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const bw = iw / series.length, gap = Math.min(2, bw * .2);
  const y = v => P.t + ih - v / top * ih;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const every = Math.ceil(series.length / 8);
  const h = hover != null ? series[hover] : null;
  const label = METRICS.find(m => m[0] === metric)?.[1] || "";
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${label} по периодам`} onMouseLeave={() => setHover(null)}>
        {ticks.map(t => <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="grid" /><text x={P.l - 8} y={y(t) + 4} className="axis" textAnchor="end">{t >= 1000 ? Math.round(t / 100) / 10 + "k" : t}</text></g>)}
        {series.map((x, i) => {
          const bx = P.l + i * bw + gap / 2, bh = Math.max(val(x) ? 2 : 0, ih - (y(val(x)) - P.t));
          return <g key={x.key}>
            {bh > 0 && <path className={"bar" + (hover === i ? " on" : "")} d={roundTop(bx, P.t + ih - bh, Math.max(1, bw - gap), bh, Math.min(4, (bw - gap) / 2))} />}
            <rect x={P.l + i * bw} y={P.t} width={bw} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1} />
            {i % every === 0 && <text x={P.l + i * bw + bw / 2} y={H - 8} className="axis" textAnchor="middle">{fmtKey(x.key, unit)}</text>}
          </g>;
        })}
      </svg>
      {h && <div className="chart-tip" style={{ left: `${(P.l + hover * bw + bw / 2) / W * 100}%` }}>
        <b>{unit === "week" ? "Неделя с " : ""}{fmtKey(h.key, unit)}</b><span>{rub(h.revenue)}</span>
        <span>{h.orders} {plural(h.orders, ["заказ", "заказа", "заказов"])} · {h.items} {plural(h.items, ["модель", "модели", "моделей"])}</span>
        {h.newCustomers > 0 && <span>новых покупателей: {h.newCustomers}</span>}{h.free > 0 && <span>бесплатных заказов: {h.free}</span>}</div>}
    </div>
  );
}

// Когда покупают: день недели × час. Насыщенность клетки — число оплаченных заказов, число — в подсказке и подписи.
const WEEK = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
function Heatmap({ heat }) {
  const [sel, setSel] = useState(null); // [день, час] под курсором или выбранная касанием
  const max = Math.max(1, ...heat.flat());
  const byHour = Array.from({ length: 24 }, (_, h) => heat.reduce((a, r) => a + r[h], 0));
  const byDay = heat.map(r => r.reduce((a, x) => a + x, 0));
  const bestH = byHour.indexOf(Math.max(...byHour)), bestD = byDay.indexOf(Math.max(...byDay));
  const hh = h => String(h).padStart(2, "0");
  const orders = n => `${n} ${plural(n, ["заказ", "заказа", "заказов"])}`;
  const DAYS = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"];
  const [d, h] = sel || [];
  return (
    <section className="panel"><h2>Когда покупают</h2>
      <p className="panel-sub">Оплаченные заказы по дню недели и часу, московское время. Больше всего заказов по дню недели — {DAYS[bestD]}, по часу — {hh(bestH)}:00–{hh(bestH)}:59. Чем ярче клетка, тем больше заказов.</p>
      <div className={"heat-info" + (sel ? " on" : "")} aria-live="polite">
        {sel ? <><b>{WEEK[d]}, {hh(h)}:00–{hh(h)}:59 — {orders(heat[d][h])}</b><span>{DAYS[d]} всего: {orders(byDay[d])} · в {hh(h)}:00 по всем дням: {orders(byHour[h])}</span></>
          : <span>Наведите на клетку или нажмите на неё, чтобы увидеть число заказов</span>}
      </div>
      <div className="heat" role="grid" aria-label="Заказы по дню недели и часу" onMouseLeave={() => setSel(null)}>
        <div className="heat-row" role="row"><span role="columnheader" />{byHour.map((_, x) => <span key={x} className={"heat-h" + (h === x ? " on" : "")} role="columnheader">{x % 3 === 0 ? x : ""}</span>)}</div>
        {heat.map((row, y) => (
          <div className="heat-row" role="row" key={y}><span className={"heat-d" + (d === y ? " on" : "")} role="rowheader">{WEEK[y]}</span>
            {row.map((n, x) => <button key={x} type="button" role="gridcell" className={"heat-c" + (d === y && h === x ? " on" : "")}
              style={{ "--a": n ? .12 + n / max * .88 : 0 }} aria-label={`${WEEK[y]}, ${hh(x)}:00 — ${orders(n)}`}
              onMouseEnter={() => setSel([y, x])} onFocus={() => setSel([y, x])} onClick={() => setSel([y, x])} />)}
          </div>
        ))}
      </div>
    </section>
  );
}
function niceStep(max) {
  const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw)), n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
function roundTop(x, y, w, h, r) {
  r = Math.min(r, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

// Таблица с полоской доли: значение текстом, полоска — только для сравнения на глаз
function ShareTable({ title, rows, cols, value }) {
  const max = Math.max(1, ...rows.map(value));
  return (
    <section className="panel"><h2>{title}</h2>
      {rows.length ? <table className="share-tbl">
        <thead><tr>{cols.map(c => <th key={c[0]} className={c[2] ? "r" : ""}>{c[0]}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i}>{cols.map(([h, get, right], j) => (
            <td key={h} className={right ? "r mono" : ""}>{j === 0 ? <><span>{get(r)}</span><i className="share-bar" style={{ width: value(r) / max * 100 + "%" }} /></> : get(r)}</td>
          ))}</tr>
        ))}</tbody>
      </table> : <p className="panel-sub">Нет данных за период.</p>}
    </section>
  );
}

const mskToday = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
const ruDate = k => k.split("-").reverse().join(".");
export function AdminAnalytics() {
  const [days, setDays] = useState(30);
  const [range, setRange] = useState(null); // { from, to } — свои даты
  const [draft, setDraft] = useState(() => ({ from: "", to: mskToday() }));
  const [metric, setMetric] = useState("revenue");
  const [allModels, setAllModels] = useState(false);
  const [data, setData] = useState(null), [err, setErr] = useState("");
  const query = range ? `from=${range.from}&to=${range.to}` : `days=${days}`;
  const load = useCallback(async () => {
    setErr("");
    const { ok, data } = await api(`/api/admin/analytics?${query}`);
    if (ok) setData(data); else setErr(data.error || "Не получилось загрузить аналитику");
  }, [query]);
  useEffect(() => { load(); }, [load]);
  const k = data?.kpi, p = data?.prev;
  const applyRange = e => { e.preventDefault(); if (draft.from && draft.to && draft.from <= draft.to) setRange({ ...draft }); };
  const prevNote = p ? "к прошлому периоду такой же длины" : "";
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Аналитика заказов</h1></div>
        <div className="an-tools">
          <div className="seg" role="group" aria-label="Период">{PERIODS.map(([d, t]) => <button key={d} type="button" aria-pressed={!range && days === d} onClick={() => { setRange(null); setDays(d); }}>{t}</button>)}</div>
          <a className="btn" href={`/api/admin/analytics/xlsx?${query}`} download><Download size={15} aria-hidden="true" /> Скачать Excel</a>
        </div></div>
      <form className="an-range" onSubmit={applyRange}>
        <label>С <input type="date" value={draft.from} max={draft.to || mskToday()} onChange={e => setDraft(d => ({ ...d, from: e.target.value }))} required /></label>
        <label>по <input type="date" value={draft.to} min={draft.from} max={mskToday()} onChange={e => setDraft(d => ({ ...d, to: e.target.value }))} required /></label>
        <button type="submit" className={"btn" + (range ? " primary" : "")} disabled={!draft.from || !draft.to || draft.from > draft.to}>Показать</button>
        {data && <span className="panel-sub">{range ? "Свой период: " : "Период: "}{ruDate(data.period.fromKey)} — {ruDate(data.period.toKey)}</span>}
      </form>
      {err && <div className="empty-state">{err}</div>}
      {!data ? <div className="skeleton" aria-busy="true">Считаем…</div> : <>
        <div className="stat-row">
          <Kpi label="Выручка" value={rub(k.revenue)} cur={k.revenue} prev={p?.revenue} money />
          <Kpi label="Оплаченные заказы" value={k.orders} cur={k.orders} prev={p?.orders} />
          <Kpi label="Средний чек" value={rub(k.avg)} cur={k.avg} prev={p?.avg} money />
          <Kpi label="Продано моделей" value={k.items} cur={k.items} prev={p?.items} />
        </div>
        <div className="stat-row">
          <Kpi label="Покупатели" value={k.customers} note={`новых ${k.newCustomers} · повторных ${k.returning}`} />
          <Kpi label="Выручка на покупателя" value={rub(k.perCustomer)} cur={k.perCustomer} prev={p?.perCustomer} money />
          <Kpi label="Моделей в заказе" value={String(k.perOrder).replace(".", ",")} note={`из них подарком по акциям: ${k.gifts}`} />
          <Kpi label="Скидки" value={rub(k.discounts)} cur={k.discounts} prev={p?.discounts} money />
        </div>
        <div className="stat-row">
          <Kpi label="Оплатили из оформивших" value={Math.round(k.conversion * 100) + "%"} note={`${k.payers} из ${k.people} ${plural(k.people, ["человека", "человек", "человек"])}`} />
          <Kpi label="Не дошли до оплаты" value={k.lostPeople} note={k.lostPeople ? `${plural(k.lostPeople, ["человек", "человека", "человек"])} · заказы на ${rub(k.lostSum)}` : "все оформившие оплатили"} />
          <Kpi label="Бесплатные модели" value={k.freeItems} note={`${k.freeOrders} ${plural(k.freeOrders, ["заказ", "заказа", "заказов"])}`} />
          <Kpi label="Скачано моделей" value={data.downloadsUnique} note={`нажатий «Скачать»: ${data.downloads}`} />
        </div>
        {p && <p className="panel-sub an-note">Проценты — {prevNote}.</p>}
        <section className="panel"><div className="panel-h"><h2>{METRICS.find(m => m[0] === metric)[1]} {data.period.unit === "day" ? "по дням" : data.period.unit === "week" ? "по неделям" : "по месяцам"}</h2>
          <div className="seg small" role="group" aria-label="Что показать на графике">{METRICS.map(([m, t]) => <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)}>{t}</button>)}</div></div>
          {k.orders ? <RevenueChart series={data.series} unit={data.period.unit} metric={metric} /> : <p className="panel-sub">За этот период оплаченных заказов нет.</p>}
          <details className="chart-table"><summary>Таблицей</summary>
            <table className="share-tbl"><thead><tr><th>Период</th><th className="r">Заказы</th><th className="r">Модели</th><th className="r">Новые</th><th className="r">Скидки</th><th className="r">Выручка</th></tr></thead>
              <tbody>{data.series.filter(x => x.orders || x.free).map(x => <tr key={x.key}><td>{fmtKey(x.key, data.period.unit)}</td><td className="r mono">{x.orders}</td><td className="r mono">{x.items}</td><td className="r mono">{x.newCustomers}</td><td className="r mono">{rub(x.discount)}</td><td className="r mono">{rub(x.revenue)}</td></tr>)}</tbody></table>
          </details>
        </section>
        <div className="an-grid">
          <AllModels data={data} all={allModels} setAll={setAllModels} query={query} />
          <ShareTable title="Категории" rows={data.categories} value={r => r.revenue}
            cols={[["Категория", r => r.name], ["Шт.", r => r.count, 1], ["Подарком", r => r.gifts, 1], ["Выручка", r => rub(r.revenue), 1]]} />
          <ShareTable title="Лучшие покупатели" rows={data.buyers} value={r => r.revenue}
            cols={[["Покупатель", r => <>{r.email || r.tg || "—"}{r.isNew && <span className="tag">новый</span>}</>], ["Заказы", r => r.orders, 1], ["Модели", r => r.items, 1], ["Сумма", r => rub(r.revenue), 1]]} />
          <ShareTable title="Сколько моделей в заказе" rows={data.baskets} value={r => r.orders}
            cols={[["Моделей", r => r.name], ["Заказы", r => r.orders, 1], ["Выручка", r => rub(r.revenue), 1]]} />
          <ShareTable title="Откуда заказы" rows={data.channels} value={r => r.revenue}
            cols={[["Канал", r => r.name], ["Заказы", r => r.orders, 1], ["Средний чек", r => rub(r.avg), 1], ["Выручка", r => rub(r.revenue), 1]]} />
          <ShareTable title="Способы оплаты" rows={data.methods} value={r => r.revenue}
            cols={[["Способ", r => r.name], ["Заказы", r => r.orders, 1], ["Средний чек", r => rub(r.avg), 1], ["Выручка", r => rub(r.revenue), 1]]} />
          <ShareTable title="Промокоды и скидки" rows={data.discounts} value={r => r.orders}
            cols={[["Скидка", r => r.name], ["Заказы", r => r.orders, 1], ["Скидка всего", r => rub(r.discount), 1], ["Выручка", r => rub(r.revenue), 1]]} />
          {data.freeTop?.length > 0 && <ShareTable title={`Бесплатные модели · ${k.freeOrders} ${plural(k.freeOrders, ["заказ", "заказа", "заказов"])}`} rows={data.freeTop} value={r => r.count}
            cols={[["Модель", r => r.name], ["Взяли", r => r.count, 1], ["Скачали", r => r.downloads, 1]]} />}
        </div>
        {k.orders > 0 && <Heatmap heat={data.heat} />}
        <p className="panel-sub">Выручка — сумма оплаченных заказов по дате оплаты, московское время. Бесплатные модели не входят в заказы, средний чек и покупателей. «Оплатили из оформивших» — доля людей: кто оформил заказ несколько раз и оплатил один, считается оплатившим. «Скачали» — в скольких заказах модель скачана хотя бы раз.{data.testOrders ? ` Тестовые заказы (${data.testOrders}) не учитываются.` : ""} Не оплачено: {data.statuses.pending} ожидают оплаты, {data.statuses.canceled} отменены (неоплаченные заказы отменяются через час). В Excel — те же цифры и полные списки: все модели, покупатели и заказы периода.</p>
      </>}
    </>
  );
}

// Популярные модели: первые 10, по кнопке — все проданные за период (подгружаются из выгрузки страницы)
function AllModels({ data, all, setAll, query }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { setRows(null); }, [query]);
  useEffect(() => {
    if (!all || rows) return;
    api(`/api/admin/analytics/models?${query}`).then(({ ok, data }) => ok && setRows(data.models));
  }, [all, rows, query]);
  const list = all && rows ? rows : data.top;
  return (
    <div className="an-models">
      <ShareTable title={all ? `Все проданные модели · ${data.modelsCount}` : "Популярные модели"} rows={list} value={r => r.count}
        cols={[["Модель", r => r.name], ["Шт.", r => r.count, 1], ["Подарком", r => r.gifts, 1], ["Скачали", r => r.downloads, 1], ["Выручка", r => rub(r.revenue), 1]]} />
      {data.modelsCount > 10 && <button type="button" className="mini-btn an-more" onClick={() => setAll(!all)}>{all ? "Свернуть до 10" : `Показать все ${data.modelsCount}`}</button>}
    </div>
  );
}

// ---------- оплата ----------
export function AdminPayments() {
  const { s, set, admin, toast, loadAdmin } = useStore();
  const p = mergePayments(s.payments);
  const sv = admin?.services || {};
  const prov = sv.payProvider || null; // "tochka" | "yookassa" | null
  const t = admin?.tochka || null;
  const upd = patch => set(x => ({ payments: { ...mergePayments(x.payments), ...patch } }));
  const [cleaning, setCleaning] = useState(false), [confirm, setConfirm] = useState(false), [busy, setBusy] = useState("");
  const real = PAY_METHODS.filter(m => !m.test && methodFor(m, prov || "tochka"));
  const supported = m => !t?.modes?.length || prov !== "tochka" || t.modes.includes(m.tochka);
  const onCount = real.filter(m => p[m.id] && supported(m)).length;
  const testN = admin?.testOrders || 0;
  const clean = async () => {
    setCleaning(true);
    const { ok, data } = await api("/api/admin/test-orders", { method: "DELETE" });
    setCleaning(false); setConfirm(false);
    if (ok) { toast(`Удалено тестовых заказов: ${data.deleted}`); loadAdmin(); } else toast(data.error || "Не получилось удалить");
  };
  const tochka = async action => {
    setBusy(action);
    const { ok, data } = await api("/api/admin/tochka", { method: "POST", body: JSON.stringify({ action }) });
    setBusy("");
    if (ok) { toast(action === "webhook" ? "Уведомления об оплате подключены" : "Соединение с Точкой работает"); loadAdmin(); }
    else toast(data.error || "Не получилось", 6000);
  };
  const MODE = { sbp: "СБП", card: "карты", tinkoff: "T-Pay", dolyame: "Долями" };
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Оплата</h1></div></div>
      <section className="panel"><h2>Интернет-эквайринг Точки</h2>
        {!sv.tochka ? <>
          <div className="svc-line">{prov === "yookassa" ? "Сейчас оплата идёт через ЮKassa. " : ""}Точка не подключена: на сервере нужен JWT-ключ (TOCHKA_JWT) и client_id (TOCHKA_CLIENT_ID).</div>
          <ol className="steps-list">
            <li>В интернет-банке Точки: «Сервисы» → «Интернет-эквайринг» → заявка, адрес сайта <b>greennessx.ru</b>. Там же подключите фискализацию (чеки 54-ФЗ) у партнёра Точки.</li>
            <li>«Сервисы» → «Интеграции и API» → «Создать JWT-ключ» с разрешениями на эквайринг, клиентов и вебхуки. Сохраните ключ и client_id в файл на компьютере — в чат их не пишите.</li>
            <li>Ключ прописывается в настройках сервера, после этого здесь появятся кнопки проверки.</li>
          </ol>
        </> : <>
          <div className={"svc-line " + (t?.ready ? "on" : "")}>
            {t?.ready ? `Торговая точка «${t.name || "—"}» работает${t.rate != null ? `, комиссия по карте ${t.rate}%` : ""}${t.cashbox ? `, касса: ${t.cashbox}` : ""}.`
              : t ? `Торговая точка ещё не готова: статус ${t.status}. Эквайринг включится, когда банк закончит подключение.`
              : "Ключ Точки задан. Нажмите «Проверить соединение»."}
          </div>
          {t && <dl className="kv">
            <div><dt>Код клиента</dt><dd className="mono">{t.customerCode || "—"}</dd></div>
            <div><dt>merchantId</dt><dd className="mono">{t.merchantId || "—"}</dd></div>
            <div><dt>Сайт точки</dt><dd>{t.url || "—"}</dd></div>
            <div><dt>Способы у банка</dt><dd>{t.modes?.length ? t.modes.map(m => MODE[m] || m).join(", ") : "—"}</dd></div>
            <div><dt>Уведомления об оплате</dt><dd>{t.webhook ? `подключены ${new Date(t.webhook.at).toLocaleDateString("ru-RU")}` : "не подключены"}</dd></div>
            <div><dt>Проверено</dt><dd>{t.checkedAt ? new Date(t.checkedAt).toLocaleString("ru-RU") : "—"}</dd></div>
          </dl>}
          <div className="actions">
            <button type="button" className="btn" disabled={!!busy} onClick={() => tochka("check")}>{busy === "check" ? "Проверяем…" : "Проверить соединение"}</button>
            <button type="button" className={"btn" + (t?.webhook ? "" : " primary")} disabled={!!busy || !sv.tochka} onClick={() => tochka("webhook")}>{busy === "webhook" ? "Подключаем…" : t?.webhook ? "Переподключить уведомления" : "Подключить уведомления об оплате"}</button>
          </div>
          <p className="panel-sub">Без уведомлений оплата всё равно подтвердится, когда покупатель вернётся на сайт, но с ними — сразу, даже если он закрыл вкладку. Для проверки Точка просит провести оплату на 1 ₽ и вернуть её: «Заказы» → «Вернуть деньги».</p>
        </>}
      </section>

      <section className="panel"><h2>Способы оплаты на сайте</h2>
        {!prov && <div className="svc-line">Пока эквайринг не подключён, настоящие способы покупателям не показываются.</div>}
        <div className="pay-admin">
          {real.map(m => (
            <label key={m.id} className={"pay-row" + (p[m.id] && supported(m) ? " on" : "")}>
              <span className="payment-icon">{m.icon}</span>
              <span><b>{m.name}</b><small>{supported(m) ? m.note : "Не подключён у торговой точки в Точке"}</small></span>
              <span className="switch"><input type="checkbox" checked={!!p[m.id]} onChange={e => upd({ [m.id]: e.target.checked })} aria-label={`${m.name}: показывать покупателям`} /><span className="track" /></span>
            </label>
          ))}
        </div>
        {!onCount && <p className="err">Все способы выключены — покупатели не смогут оплатить заказ.</p>}
        <p className="panel-sub">Включённые способы видны покупателям и перечислены на странице «Оплата и безопасность». Выбранный способ сразу открывает нужную форму на странице банка.</p>
      </section>

      <section className="panel"><h2>Тестовая оплата</h2>
        <p className="panel-sub">Весь путь покупки без денег: заказ, страница «оплаты», письмо, ссылка на заказ, скачивание. Тестовые заказы помечаются, не попадают в аналитику, не дают скидку постоянного и не расходуют промокоды.</p>
        <label className={"pay-row" + (p.test ? " on" : "")}>
          <span className="payment-icon">✓</span>
          <span><b>Тестовая оплата</b><small>{p.test ? (p.testFor === "all" ? "Включена для всех посетителей" : "Включена только для вас") : "Выключена"}</small></span>
          <span className="switch"><input type="checkbox" checked={!!p.test} onChange={e => upd({ test: e.target.checked })} aria-label="Тестовая оплата" /><span className="track" /></span>
        </label>
        {p.test && (
          <div className="radio-list" role="radiogroup" aria-label="Кому видна тестовая оплата">
            <label className="check"><input type="radio" name="testFor" checked={p.testFor !== "all"} onChange={() => upd({ testFor: "admin" })} />
              <span><b>Только мне</b> — видна в этом браузере, пока вы вошли в админку. Безопасно на работающем сайте.</span></label>
            <label className="check"><input type="radio" name="testFor" checked={p.testFor === "all"} onChange={() => upd({ testFor: "all" })} />
              <span><b>Всем посетителям</b> — для показа магазина. Любой сможет «купить» и скачать модели бесплатно.</span></label>
          </div>
        )}
        {p.test && p.testFor === "all" && <p className="err">Внимание: пока включено «всем», файлы можно получить без оплаты. Выключите перед запуском продаж.</p>}
        <div className="actions">
          <span className="panel-sub">Тестовых заказов: {testN}</span>
          {testN > 0 && !confirm && <button type="button" className="btn" onClick={() => setConfirm(true)}><Trash2 size={14} /> Удалить тестовые заказы</button>}
        </div>
        {confirm && <div className="confirm"><span>Удалить {testN} тестовых заказов и журнал их скачиваний? Вернуть их будет нельзя. Настоящие заказы не затрагиваются.</span>
          <button type="button" className="btn danger" disabled={cleaning} onClick={clean}>{cleaning ? "Удаляем…" : "Удалить"}</button>
          <button type="button" className="btn" onClick={() => setConfirm(false)}>Оставить</button></div>}
      </section>
    </>
  );
}
