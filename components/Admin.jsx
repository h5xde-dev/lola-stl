"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, BadgePercent, GripVertical, ChartColumn, ChevronDown, CreditCard, Cloud, CloudOff, FolderTree, Gift, House, Layers, LayoutGrid, LogOut, Mail, Newspaper, Plus, ReceiptText, Search, Sparkles, Users } from "lucide-react";
import ModelArt from "./ModelArt";
import { Brand } from "./Shell";
import { api, useStore } from "./Store";
import { uploadModelFile } from "./uploader";
import { uploadImage } from "./media";
import { SeoFields } from "./AdminContent";
import { companyMissing } from "@/lib/content";
import { categoryHref, filesMb, kindName, modelFiles, slugify } from "@/lib/models";
import { listPrice, paidPrice, plantQuote, quote, today } from "@/lib/pricing";
import { fmtDay, fmtSize, models, rub, zipMb } from "@/lib/format";

const live = s => s.models.filter(m => !m.deleted);

const SYNC = ["categories", "models", "promoCodes", "bundles", "prices", "promo", "promoAuto", "promoStart", "promoEnd", "loyalty", "articles", "home", "seo", "company", "payments"];

function AdminLogin({ onDone }) {
  const [login, setLogin] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr("");
    const { ok, data } = await api("/api/admin/login", { method: "POST", body: JSON.stringify({ login, password: pw }) });
    setBusy(false);
    if (ok) onDone(); else setErr(data.error || "Не получилось войти");
  };
  return (
    <div className="inner-page"><form className="checkout-form" style={{ maxWidth: 380, margin: "60px auto" }} onSubmit={submit}>
      <Brand sub="АДМИН-ПАНЕЛЬ" />
      <label className="form-label">Логин<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={login} onChange={e => setLogin(e.target.value)} autoFocus /></label>
      <label className="form-label">Пароль<input name="password" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} /></label>
      {err && <span className="err">{err}</span>}
      <button type="submit" className="button button-dark full" disabled={busy || !login || !pw}>{busy ? "Входим…" : "Войти"}</button>
    </form></div>
  );
}

export function AdminShell({ children }) {
  const { s, set, promo, cats, admin, loadAdmin, toast } = useStore();
  const path = usePathname();
  const [auth, setAuth] = useState("loading");
  const [save, setSave] = useState("ok");
  const snap = useRef(null);
  useEffect(() => { loadAdmin().then(st => setAuth(st === 200 ? "ok" : st === 401 ? "login" : "error")); }, [loadAdmin]);

  // Автосохранение: всё, что изменилось после загрузки из базы, через 0,7 с уходит на сервер.
  // Модели — только изменённые и с номером версии (rev): сервер не даст старым данным затереть новые
  // и никогда не удаляет модель, если её просто нет в запросе. Запросы идут строго по очереди,
  // а содержимое запроса собирается в момент отправки — из самого свежего состояния.
  const sRef = useRef(s); sRef.current = s;
  const revs = useRef({});
  const queue = useRef(Promise.resolve());
  const modelJson = m => { const { rev, ...rest } = m; return JSON.stringify(rest); };
  const modelMap = list => Object.fromEntries((list || []).map(m => [m.id, modelJson(m)]));
  const flush = useCallback(async () => {
    const cur = sRef.current, sn = snap.current;
    if (!sn) return;
    const json = Object.fromEntries(SYNC.map(k => [k, JSON.stringify(cur[k] ?? null)]));
    const models = modelMap(cur.models);
    const changed = SYNC.filter(k => k !== "models" && json[k] !== sn.json[k]);
    const changedModels = (cur.models || []).filter(m => models[m.id] !== sn.models[m.id])
      .map(m => ({ ...m, rev: Math.max(Number(m.rev) || 0, revs.current[m.id] || 0) }));
    if (!changed.length && !changedModels.length) { setSave("ok"); return; }
    const payload = Object.fromEntries(changed.map(k => [k, cur[k]]));
    if (changedModels.length) payload.modelsChanged = changedModels;
    const { ok, data } = await api("/api/admin/state", { method: "PUT", body: JSON.stringify(payload) });
    if (!ok) {
      setSave("error"); toast(data.error || "Не получилось сохранить изменения");
      if (data?.error?.includes("вход")) setAuth("login");
      return;
    }
    changed.forEach(k => { sn.json[k] = json[k]; });
    const got = data.models?.revs || {}, conflicts = data.models?.conflicts || [];
    Object.entries(got).forEach(([id, rev]) => { revs.current[id] = rev; sn.models[id] = models[id]; });
    if (Object.keys(got).length) set(p => ({ models: p.models.map(m => (got[m.id] ? { ...m, rev: got[m.id] } : m)) }));
    if (conflicts.length) {
      const names = conflicts.map(id => (cur.models || []).find(m => m.id === id)?.name || id).slice(0, 3).join(", ");
      setSave("error");
      toast(`Не сохранено: ${names} — эту модель уже изменили в другой вкладке или на другом устройстве. Обновите страницу (F5).`);
      return;
    }
    setSave("ok");
  }, [toast, set]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!admin) return;
    const json = Object.fromEntries(SYNC.map(k => [k, JSON.stringify(s[k] ?? null)]));
    const models = modelMap(s.models);
    if (!snap.current || snap.current.at !== admin.loadedAt) { snap.current = { at: admin.loadedAt, json, models }; revs.current = {}; return; }
    const dirty = SYNC.some(k => k !== "models" && json[k] !== snap.current.json[k]) || Object.keys(models).some(id => models[id] !== snap.current.models[id]);
    if (!dirty) return;
    setSave("saving");
    const t = setTimeout(() => { queue.current = queue.current.then(flush, flush); }, 700);
    return () => clearTimeout(t);
  }, [s, admin, flush]); // eslint-disable-line react-hooks/exhaustive-deps

  if (auth === "loading") return <div className="inner-page"><div className="skeleton" aria-busy="true">Загружаем данные…</div></div>;
  if (auth === "login") return <AdminLogin onDone={() => loadAdmin().then(st => setAuth(st === 200 ? "ok" : "login"))} />;
  if (auth === "error") return <div className="inner-page"><div className="empty-state">Сервер не ответил. Обновите страницу через минуту.</div></div>;

  const seoRole = admin?.role === "seo";
  const tab = ["prices", "raffles", "orders", "customers", "categories", "promo", "bundles", "outbox", "analytics", "home", "articles", "seo", "payments"].find(t => path.startsWith("/admin/" + t)) || "models";
  const link = (href, Icon, t, n, k) => (!seoRole || SEO_TABS.includes(k)) && <Link href={href} aria-current={tab === k ? "page" : undefined}><Icon size={17} aria-hidden="true" /><span>{t}</span><small>{n}</small></Link>;
  return (
    <div className="admin-page">
      <aside className="admin-sidebar">
        <Brand sub="АДМИН-ПАНЕЛЬ" href="/admin" />
        <nav aria-label="Разделы админки">
          {link("/admin", LayoutGrid, "Модели", live(s).length, "models")}
          {link("/admin/categories", FolderTree, "Категории", cats.length, "categories")}
          {link("/admin/orders", ReceiptText, "Заказы", s.orders.length, "orders")}
          {link("/admin/customers", Users, "Покупатели", "", "customers")}
          {link("/admin/prices", Sparkles, "Цены и акции", promo ? "1+1" : "2+1", "prices")}
          {link("/admin/promo", BadgePercent, "Промокоды", (s.promoCodes || []).filter(c => !c.deleted && c.active).length, "promo")}
          {link("/admin/raffles", Gift, "Розыгрыши", "", "raffles")}
          {link("/admin/bundles", Layers, "Наборы", (s.bundles || []).filter(b => !b.deleted && b.active).length, "bundles")}
          {link("/admin/payments", CreditCard, "Оплата", s.payments?.test ? "тест" : "", "payments")}
          {link("/admin/analytics", ChartColumn, "Аналитика", "", "analytics")}
          {link("/admin/home", House, "Главная", "", "home")}
          {link("/admin/articles", Newspaper, "Статьи", (s.articles || []).filter(a => !a.deleted && a.published).length, "articles")}
          {link("/admin/seo", Search, seoRole ? "SEO" : "SEO и реквизиты", companyMissing(s.company || {}).length ? "!" : "", "seo")}
          {link("/admin/outbox", Mail, "Письма", "", "outbox")}
        </nav>
        <div className={"save-state " + save} role="status">
          {save === "error" ? <><CloudOff size={14} /> Не сохранено</> : save === "saving" ? <><Cloud size={14} /> Сохраняем…</> : <><Cloud size={14} /> Всё сохранено</>}
        </div>
        <button type="button" className="back-store" style={{ border: 0, background: "none", cursor: "pointer", marginTop: 8 }} onClick={async () => { await api("/api/admin/logout", { method: "POST" }); location.reload(); }}><LogOut size={14} /> Выйти</button>
        <Link href="/" className="back-store" style={{ marginTop: 8 }}><ArrowLeft size={14} /> На сайт</Link>
      </aside>
      <section className="admin-main">
        {!seoRole && tab !== "seo" && companyMissing(s.company || {}).length > 0 && <div className="adm-banner">Для подключения эквайринга заполните реквизиты продавца: {companyMissing(s.company || {}).join(", ")}. <Link href="/admin/seo#company">Заполнить</Link></div>}
        {seoRole && !SEO_TABS.includes(tab) ? <div className="empty-state">Этот раздел доступен только владелице магазина. <Link href="/admin">К моделям</Link></div> : children}
      </section>
    </div>
  );
}

const Eyebrow = () => <span className="eyebrow">Магазин · управление</span>;
// Разделы, доступные сеошнику (вход SEO_LOGIN): тексты и SEO без заказов, денег и покупателей
const SEO_TABS = ["models", "categories", "articles", "seo"];
const useSeoRole = () => useStore().admin?.role === "seo";

export function AdminModels() {
  if (useSeoRole()) return <AdminSeoModels />;
  return <AdminModelsFull />;
}
function AdminModelsFull() {
  const { s, set, toast, cats } = useStore();
  const [q, setQ] = useState("");
  const L = live(s), hid = L.filter(m => m.hidden).length, mb = L.reduce((a, m) => a + (m.mb || 0), 0);
  const sales = {};
  s.orders.forEach(o => o.items.forEach(id => { sales[id] = (sales[id] || 0) + 1; }));
  const list = L.filter(m => !q.trim() || m.name.toLowerCase().includes(q.trim().toLowerCase()));
  const searching = !!q.trim();
  // Порядок в каталоге: models[].order (1…n). Сервер отдаёт модели уже отсортированными по нему.
  const moveTo = (id, pos) => {
    const ids = L.map(m => m.id).filter(x => x !== id);
    ids.splice(Math.max(0, Math.min(ids.length, pos)), 0, id);
    const rank = new Map(ids.map((x, i) => [x, i + 1]));
    set(p => ({ models: p.models.map(m => (rank.has(m.id) ? { ...m, order: rank.get(m.id) } : m)).sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9)) }));
  };
  const idx = id => L.findIndex(m => m.id === id);
  // Перетаскивание за ручку: работает мышью и пальцем (pointer-события)
  const [drag, setDrag] = useState(null); // { id, over }
  const startDrag = (e, id) => {
    if (searching) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ id, over: id });
  };
  const onDragMove = e => {
    if (!drag) return;
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("tr[data-id]");
    if (row && row.dataset.id !== drag.over) setDrag(d => ({ ...d, over: row.dataset.id }));
  };
  const endDrag = () => {
    if (drag && drag.over !== drag.id) { moveTo(drag.id, idx(drag.over)); toast("Порядок моделей сохранён"); }
    setDrag(null);
  };
  const pub = (m, on) => {
    set(p => ({ models: p.models.map(x => x.id === m.id ? { ...x, hidden: !on } : x) }));
    toast(on ? `«${m.name}» снова в каталоге` : `«${m.name}» скрыта из каталога`);
  };
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Модели</h1></div><Link href="/admin/models/new" className="button button-dark"><Plus size={16} /> Добавить модель</Link></div>
      <div className="stat-row">
        <div className="stat"><span>В каталоге</span><b>{L.length - hid}</b></div>
        <div className="stat"><span>Скрыто</span><b>{hid}</b></div>
        <div className="stat"><span>Файлы в хранилище</span><b>{fmtSize(mb)}</b></div>
      </div>
      <input className="search" type="search" placeholder="Найти модель" value={q} onChange={e => setQ(e.target.value)} aria-label="Найти модель" />
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th title="Порядок в каталоге">№</th><th></th><th>Название</th><th>Тип</th><th className="r">Файл</th><th className="r">Продажи</th><th>В каталоге</th><th></th></tr></thead>
        <tbody>
          {list.length ? list.map(m => (
            <tr key={m.id} data-id={m.id} className={(m.hidden ? "off " : "") + (drag?.id === m.id ? "dragging " : "") + (drag && drag.over === m.id && drag.id !== m.id ? "drop-here" : "")}>
              <td className="order-cell">
                <button type="button" className="drag-handle" aria-label={`Перетащить «${m.name}»`} title={searching ? "Сбросьте поиск, чтобы перетаскивать" : "Перетащите, чтобы поменять порядок"} disabled={searching}
                  onPointerDown={e => startDrag(e, m.id)} onPointerMove={onDragMove} onPointerUp={endDrag} onPointerCancel={() => setDrag(null)}><GripVertical size={16} /></button>
                <input className="order-input" type="number" min={1} max={L.length} key={idx(m.id)} defaultValue={idx(m.id) + 1} aria-label={`Позиция «${m.name}» в каталоге`}
                  onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
                  onBlur={e => { const n = Math.round(+e.target.value); if (n && n - 1 !== idx(m.id)) { moveTo(m.id, n - 1); toast(`«${m.name}» теперь на ${n}-м месте`); } }} />
                <span className="order-arrows">
                  <button type="button" aria-label="Выше" disabled={idx(m.id) === 0} onClick={() => moveTo(m.id, idx(m.id) - 1)}><ArrowUp size={13} /></button>
                  <button type="button" aria-label="Ниже" disabled={idx(m.id) === L.length - 1} onClick={() => moveTo(m.id, idx(m.id) + 1)}><ArrowDown size={13} /></button>
                </span>
              </td>
              <td><div className="thumb"><ModelArt m={m} uid={"a-" + m.id} /></div></td>
              <td><b>{m.name}</b>{m.free && <> <span className="tag test">бесплатно</span></>}{m.isNew && <> <span className="tag">новинка</span></>}<div className="meta">{m.dims || "размер не указан"} · /models/{m.slug}</div></td>
              <td>{kindName(m, cats)}</td>
              <td className="r mono">{m.mb ? m.mb + " МБ" : "нет файла"}{modelFiles(m).length > 1 && <div className="meta">файлов: {modelFiles(m).length}</div>}</td>
              <td className="r">{sales[m.id] || 0}</td>
              <td><label className="switch" title={m.mb ? "" : "Сначала загрузите STL-файл"}>
                <input type="checkbox" checked={!m.hidden} disabled={!m.mb} onChange={e => pub(m, e.target.checked)} aria-label={`Показывать «${m.name}» в каталоге`} /><span className="track" /></label></td>
              <td className="r"><Link href={`/admin/models/${m.id}`} className="mini-btn">Изменить</Link></td>
            </tr>
          )) : <tr><td colSpan={8} className="meta" style={{ padding: 20 }}>Ничего не нашлось.</td></tr>}
        </tbody>
      </table></div>
      <p className="note">Порядок в таблице — порядок в каталоге на сайте. Перетащите строку за ручку, впишите номер позиции или нажмите стрелки. Скрытая модель пропадает из каталога, но у тех, кто её купил, файл остаётся в личном кабинете.</p>
    </>
  );
}

const newDraft = cats => ({ id: "u" + Date.now().toString(36), slug: "", name: "", category: cats[0]?.id, cat: cats[0]?.pricing || "plant", material: "", tags: [], n: 6, twist: 1, prof: "cone", color: "#9fc7b0", h: .6, r: .26, mb: 0, hidden: true, isNew: true, photos: [], dims: "", print: "", desc: "", custom: true });

export function AdminEditor({ id }) {
  if (useSeoRole()) return <AdminSeoModel id={id} />;
  return <AdminEditorFull id={id} />;
}
function AdminEditorFull({ id }) {
  const { s, set, byId, toast, cats, admin } = useStore();
  const router = useRouter();
  const isNew = id === "new";
  const [d, setD] = useState(() => isNew ? newDraft(cats) : byId[id] ? { photos: [], ...JSON.parse(JSON.stringify(byId[id])) } : null);
  const [err, setErr] = useState("");
  const [upload, setUpload] = useState(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const uploadJob = useRef(null);

  if (!d || d.deleted) return <div className="empty">Модель не найдена. <Link href="/admin">К списку</Link></div>;
  const upd = patch => setD(p => ({ ...p, ...patch }));
  const hasPh = d.photos && d.photos.length;

  // Загрузка STL/ZIP любого размера: частями прямо в хранилище (S3) или потоком на сервер.
  // Файлы модели: несколько STL/ZIP (сет, бокс из частей). Каждый грузится частями прямо в хранилище (S3)
  // или потоком на сервер. Можно выбрать сразу несколько — они загрузятся по очереди.
  const files = modelFiles(d);
  const setFiles = list => upd({ files: list, mb: filesMb(list), fileKey: undefined, file: undefined });
  const uploadOne = (f, replaceId) => new Promise(resolve => {
    const t0 = Date.now();
    setUpload({ name: f.name, total: f.size / 1048576, done: 0, speed: 0 });
    const job = uploadModelFile({ file: f, modelId: d.id, storage: admin?.services?.storage,
      onProgress: (loaded, total) => setUpload(u => u && { ...u, total: total / 1048576, done: loaded / 1048576, speed: loaded / 1048576 / Math.max(1, (Date.now() - t0) / 1000) }) });
    uploadJob.current = job;
    job.promise.then(r => {
      const mb = Math.max(1, Math.round((r.size || f.size) / 1048576));
      setD(p => {
        const cur = modelFiles(p);
        const list = replaceId ? cur.map(x => (x.id === replaceId ? { ...x, key: r.key, mb, name: x.name || f.name } : x))
          : [...cur, { id: "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), key: r.key, name: f.name, mb }];
        return { ...p, files: list, mb: filesMb(list), fileKey: undefined, file: undefined };
      });
      resolve(true);
    }).catch(e => {
      if (!e.aborted) toast(e.message === "network" ? "Связь оборвалась. Выберите тот же файл ещё раз — загрузка продолжится." : e.message);
      resolve(false);
    }).finally(() => { uploadJob.current = null; });
  });
  const startUpload = async (list, replaceId) => {
    const arr = Array.from(list || []);
    if (!arr.length) return;
    let ok = 0;
    for (const f of arr) { if (await uploadOne(f, replaceId)) ok++; else break; }
    setUpload(null);
    if (ok) toast(ok > 1 ? `Загружено файлов: ${ok}. Нажмите «Сохранить».` : "Файл загружен. Нажмите «Сохранить», чтобы модель получила его.");
  };
  const moveFile = (i, dir) => { const l = [...files], j = i + dir; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; setFiles(l); };
  // Фото загружаются на сервер (до 1600 px) и показываются на сайте в сжатом виде через next/image
  const [phBusy, setPhBusy] = useState(0);
  const addPhotos = async files => {
    const list = Array.from(files || []).slice(0, 8);
    if (!list.length) return;
    setPhBusy(list.length);
    let bad = 0;
    for (const f of list) {
      try { const src = await uploadImage(f, 1600); setD(p => ({ ...p, photos: [...(p.photos || []), src] })); }
      catch { bad++; }
      setPhBusy(n => n - 1);
    }
    toast(bad ? "Часть файлов не загрузилась: подойдут JPG, PNG или WebP" : "Фото загружены. Нажмите «Сохранить».");
  };
  const save = () => {
    if (upload || phBusy) { toast("Дождитесь окончания загрузки"); return; }
    const name = (d.name || "").trim();
    if (!name) { setErr("Укажите название: его видят покупатели."); document.getElementById("fName")?.focus(); return; }
    let slug = d.slug || slugify(name);
    const taken = new Set(s.models.filter(m => m.id !== d.id).map(m => m.slug));
    for (let i = 2; taken.has(slug); i++) slug = slugify(name) + "-" + i;
    const next = { ...d, name, slug };
    let warn = "";
    if (!next.mb && !next.hidden) { next.hidden = true; warn = " Модель скрыта, пока не загружен STL-файл."; }
    const exists = s.models.some(m => m.id === d.id);
    // Новая модель — первой в каталоге и в списке админки (и после обновления страницы тоже)
    if (!exists && !Number.isFinite(Number(next.order) || NaN)) {
      const orders = s.models.map(m => Number(m.order)).filter(Number.isFinite);
      next.order = (orders.length ? Math.min(...orders) : 1) - 1;
    }
    set(p => ({ models: exists ? p.models.map(m => m.id === d.id ? next : m) : [next, ...p.models] }));
    router.push("/admin");
    toast((exists ? "Изменения сохранены." : `«${name}» добавлена${next.hidden ? " (скрыта)" : " в каталог"}.`) + warn);
  };
  const del = () => {
    set(p => ({ models: p.models.map(m => m.id === d.id ? { ...m, deleted: true, hidden: true } : m), cart: p.cart.filter(x => x !== d.id) }));
    router.push("/admin");
    toast(`«${d.name}» удалена из каталога`);
  };
  const opt = (v, t) => <option value={v}>{t}</option>;

  return (
    <>
      <div className="adm-h"><div><span className="eyebrow">Модели · {isNew ? "новая" : "редактирование"}</span><h1>{isNew ? "Новая модель" : d.name || "Модель"}</h1></div><Link href="/admin" className="button button-outline"><ArrowLeft size={16} /> К списку</Link></div>
      <div className="editor">
        <div style={{ display: "grid", gap: 14, alignContent: "start", minWidth: 0 }}>
          <div className="editor-art"><ModelArt m={d} uid="ed" /></div>
          <div className="f"><span className="lbl">Фото</span>
            {hasPh ? <div className="photos">{d.photos.map((p, i) => (
              <span key={i}><img src={p} alt={`Фото ${i + 1}`} className={i ? "" : "cover"} />
                <button type="button" className="ph-x" aria-label={`Удалить фото ${i + 1}`} onClick={() => upd({ photos: d.photos.filter((_, j) => j !== i) })}>×</button></span>))}</div> : null}
            <div className="drop"><label className="mini-btn" htmlFor="photoIn">{phBusy ? `Загружаем… (${phBusy})` : "Добавить фото"}</label>
              <input type="file" id="photoIn" accept="image/*" multiple hidden onChange={e => { addPhotos(e.target.files); e.target.value = ""; }} />
              <span>Первое фото станет обложкой в каталоге и картинкой для соцсетей. Снимки сжимаются автоматически.</span></div></div>
          {!hasPh && (
            <div className="panel" style={{ padding: 14, gap: 10 }}>
              <span className="lbl" style={{ fontWeight: 700, fontSize: 13 }}>Схема вместо фото</span>
              <p className="panel-sub">Только в прототипе. В магазине здесь будут ваши фото.</p>
              <div className="f"><label htmlFor="fColor">Цвет пластика</label><input type="color" id="fColor" value={d.color} onChange={e => upd({ color: e.target.value })} /></div>
              <div className="f"><label htmlFor="fProf">Силуэт</label><select id="fProf" value={d.prof} onChange={e => upd({ prof: e.target.value })}>{opt("cyl", "Цилиндр")}{opt("cone", "Конус")}{opt("bulb", "Капля")}{opt("bowl", "Чаша")}{opt("hour", "С талией")}{opt("wave", "Волна")}</select></div>
              <div className="f"><label htmlFor="fN">Граней: {d.n || "гладкое"}</label><input type="range" id="fN" min="0" max="24" step="1" value={d.n || 0} onChange={e => upd({ n: +e.target.value, round: false })} /></div>
              <div className="f"><label htmlFor="fTw">Закрутка</label><input type="range" id="fTw" min="0" max="3.5" step="0.1" value={d.twist || 0} onChange={e => upd({ twist: +e.target.value })} /></div>
            </div>
          )}
        </div>
        <div className="panel">
          <div className="fgrid">
            <div className="f"><label htmlFor="fName">Название</label><input type="text" id="fName" value={d.name} placeholder="Например, Волна-2" onChange={e => upd({ name: e.target.value })} />{err && <span className="err">{err}</span>}</div>
            <div className="f"><label htmlFor="fCat">Категория</label>
              <select id="fCat" value={d.category || ""} onChange={e => { const c = cats.find(x => x.id === e.target.value); if (c) upd({ category: c.id, cat: c.pricing, h: c.pricing === "box" ? .42 : .6, r: c.pricing === "box" ? .3 : .26 }); }}>
                {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              <small>{d.cat === "box" ? "Считается по ценам боксов, без подарков." : "Участвует в «2+1» и «1+1»."} <Link href="/admin/categories" className="text-link" style={{ fontSize: 12 }}>Категории</Link></small></div>
          </div>
          <div className="f"><label htmlFor="fDesc">Описание</label><textarea id="fDesc" value={d.desc} placeholder="Пара предложений о модели. Попадает в поиск Яндекса и Google." onChange={e => upd({ desc: e.target.value })} /></div>
          <div className="fgrid">
            <div className="f"><label htmlFor="fDims">Размер после печати</label><input type="text" id="fDims" value={d.dims} placeholder="120 × 120 × 118 мм" onChange={e => upd({ dims: e.target.value })} /></div>
            <div className="f"><label htmlFor="fPrint">Настройки печати</label><input type="text" id="fPrint" value={d.print} placeholder="режим вазы, сопло 0,6 мм" onChange={e => upd({ print: e.target.value })} /></div>
            <div className="f"><label htmlFor="fMat">Пластик</label><input type="text" id="fMat" value={d.material || ""} placeholder="шёлковый PLA" onChange={e => upd({ material: e.target.value })} /></div>
            <div className="f"><label htmlFor="fTags">Метки для поиска</label><input type="text" id="fTags" value={(d.tags || []).join(", ")} placeholder="щупальца, рассада" onChange={e => upd({ tags: e.target.value.split(",").map(t => t.trim().toLowerCase()).filter(Boolean) })} /><small>Через запятую. Ищутся в каталоге и попадают в описание для поисковиков.</small></div>
            <div className="f"><label htmlFor="fSlug">Адрес страницы</label><input type="text" id="fSlug" value={d.slug} placeholder={slugify(d.name || "model")} onChange={e => upd({ slug: slugify(e.target.value) })} /><small>/models/{d.slug || slugify(d.name || "model")}</small></div>
          </div>
          <div className="f"><span className="lbl">Файлы модели{files.length ? ` · ${files.length} · ${filesMb(files)} МБ` : ""}</span>
            {files.length > 0 && <div className="file-list">
              {files.map((f, i) => (
                <div className="file-row" key={f.id}>
                  <input type="text" aria-label={`Название файла ${i + 1}`} value={f.name} onChange={e => setFiles(files.map(x => (x.id === f.id ? { ...x, name: e.target.value } : x)))} />
                  <span className="mono meta">{f.mb} МБ</span>
                  <span className="file-tools">
                    <button type="button" className="mini-btn" disabled={!!upload || !i} aria-label="Выше" onClick={() => moveFile(i, -1)}><ArrowUp size={13} /></button>
                    <button type="button" className="mini-btn" disabled={!!upload || i === files.length - 1} aria-label="Ниже" onClick={() => moveFile(i, 1)}><ArrowDown size={13} /></button>
                    <label className={"mini-btn" + (upload ? " disabled" : "")} htmlFor={"rep-" + f.id}>Заменить</label>
                    <input type="file" id={"rep-" + f.id} accept=".stl,.zip,.3mf,.obj" hidden disabled={!!upload} onChange={e => { startUpload(e.target.files, f.id); e.target.value = ""; }} />
                    <button type="button" className="mini-btn" disabled={!!upload} aria-label={`Убрать файл ${f.name}`} onClick={() => setFiles(files.filter(x => x.id !== f.id))}>×</button>
                  </span>
                </div>
              ))}
            </div>}
            <div className="drop">
              {upload ? <>
                <span className="mono" style={{ fontSize: 12, color: "var(--ink)" }}>{upload.name}</span>
                <div className="prog"><i style={{ width: Math.round(upload.done / Math.max(upload.total, .001) * 100) + "%" }} /></div>
                <span className="mono" style={{ fontSize: 12, color: "var(--ink)" }}>
                  {Math.round(upload.done)} из {Math.round(upload.total)} МБ · {upload.speed ? upload.speed.toFixed(1) + " МБ/с" : "…"}
                  {upload.speed > 0 && upload.total > upload.done ? ` · осталось ~${Math.max(1, Math.round((upload.total - upload.done) / upload.speed / 60))} мин` : ""}</span>
                <small>{admin?.services?.storage === "s3" ? "Файл уходит частями прямо в хранилище. Если связь оборвётся или вкладку закроют, выберите тот же файл ещё раз — загрузка продолжится." : "Не закрывайте страницу до конца загрузки."}</small>
                <button type="button" className="mini-btn" onClick={() => uploadJob.current?.cancel()}>Отменить загрузку</button>
              </> : <>
                {!files.length && <span>Файлы не загружены. Без файла модель нельзя показать в каталоге.</span>}
                <label className="mini-btn" htmlFor="stlIn">{files.length ? "Добавить файлы" : "Выбрать файлы"}</label>
                <input type="file" id="stlIn" accept=".stl,.zip,.3mf,.obj" multiple hidden onChange={e => { startUpload(e.target.files); e.target.value = ""; }} />
                <small>Можно выбрать сразу несколько: части сета или бокса. Покупатель скачает каждый файл отдельно. {admin?.services?.storage === "s3" ? "До 5 ГБ на файл, частями напрямую в закрытое хранилище." : "До 5 ГБ на файл, сохраняется на диск сервера сайта."}</small>
              </>}
            </div></div>
          <SeoFields title={d.seoTitle} desc={d.seoDesc} onChange={upd} idp="m"
            hintTitle={`${d.name || "Название"} — STL-модель … для 3D-печати`} hintDesc="Описание модели + размер, настройки печати и размер файла" />
          <div className="actions">
            <label className="check"><input type="checkbox" checked={!!d.free} onChange={e => upd({ free: e.target.checked })} /><span>Бесплатная модель</span></label>
            <label className="check"><input type="checkbox" checked={!!d.isNew} onChange={e => upd({ isNew: e.target.checked })} /><span>Отметить как новинку</span></label>
            <label className="check"><input type="checkbox" checked={!!d.vase} onChange={e => upd({ vase: e.target.checked })} /><span>Печать в режиме вазы</span></label>
            <label className="check"><input type="checkbox" checked={!d.hidden} onChange={e => upd({ hidden: !e.target.checked })} /><span>Показывать в каталоге</span></label>
          </div>
          <div className="actions">
            <button type="button" className="btn primary" onClick={save}>{isNew ? "Добавить модель" : "Сохранить"}</button>
            <Link href="/admin" className="btn">Отмена</Link>
            {!isNew && <button type="button" className="btn danger" style={{ marginLeft: "auto" }} onClick={() => setConfirmDel(true)}>Удалить модель</button>}
          </div>
          {confirmDel && <div className="confirm"><span>Модель пропадёт из каталога и админки. Те, кто её уже купил, сохранят доступ к файлу.</span>
            <button type="button" className="btn danger" onClick={del}>Удалить</button><button type="button" className="btn" onClick={() => setConfirmDel(false)}>Оставить</button></div>}
        </div>
      </div>
    </>
  );
}

function PriceCell({ k, label, val, prov, onSave }) {
  const id = "pr-" + k.replace(".", "-");
  return (
    <div className={"pcell" + (prov ? " prov" : "")}><label htmlFor={id}>{label}</label>
      <input type="number" min="1" step="10" id={id} defaultValue={val} key={val} inputMode="numeric"
        onBlur={e => { if (+e.target.value !== +val && !onSave(k, e.target.value)) e.target.value = val; }}
        onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      {prov && <span className="flag">не согласована</span>}</div>
  );
}

export function AdminPrices() {
  const { s, set, promo: on, toast } = useStore();
  const pr = s.prices;
  const isProv = P => pr.prov.includes(P);
  const setPrice = (key, raw) => {
    const v = Math.round(Number(raw));
    if (!Number.isFinite(v) || v <= 0) { toast("Цена должна быть больше нуля"); return false; }
    const [k, sub] = key.split(".");
    set(p => {
      const n = JSON.parse(JSON.stringify(p.prices));
      if (sub) n[k][sub] = v; else n[k] = v;
      if (k === "paid") n.prov = n.prov.filter(x => x !== +sub);
      return { prices: n };
    });
    toast("Цена сохранена. Корзина уже считает по ней.");
    return true;
  };
  const issues = [];
  for (let P = 2; P <= 8; P++) if (paidPrice(pr, P) <= paidPrice(pr, P - 1)) issues.push(`за ${models(P)} (${rub(paidPrice(pr, P))}) не дороже, чем за ${P - 1} (${rub(paidPrice(pr, P - 1))})`);
  if (+pr.box[2] <= +pr.box[1] || +pr.box[3] <= +pr.box[2] || pr.box4 * 4 <= +pr.box[3]) issues.push("цена боксов не растёт с количеством");

  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Цены и акции</h1></div><span className={"st" + (on ? "" : " off")}>Сейчас действует {on ? "«1+1»" : "«2+1»"}</span></div>
      {issues.length > 0 && <div className="warn-box">Проверьте цены: {issues.join("; ")}.</div>}
      <section className="panel"><h2>Скидка постоянным и скачивания</h2>
        <p className="panel-sub">Скидка действует со второго оплаченного заказа того же email или Telegram-аккаунта. С промокодом не суммируется: покупатель получает большую из двух. На наборы не действует.</p>
        <div className="actions">
          <label className="switch"><input type="checkbox" checked={!!s.loyalty?.on} onChange={e => set(p => ({ loyalty: { ...p.loyalty, on: e.target.checked } }))} /><span className="track" />Скидка постоянным</label>
        </div>
        <div className="price-grid">
          <PriceCell onSave={(k, v) => { const n = Math.round(Number(v)); if (!(n > 0 && n < 100)) { toast("Процент от 1 до 99"); return false; } set(p => ({ loyalty: { ...p.loyalty, percent: n } })); toast("Скидка сохранена"); return true; }}
            k="loyalty" label="Скидка, %" val={s.loyalty?.percent || 10} />
        </div>
        <p className="note">Файлы скачиваются по уникальной ссылке заказа и из личного кабинета, без ограничения числа скачиваний. Журнал скачиваний и закрытие доступа — в разделе «Заказы».</p>
      </section>
      <section className="panel"><h2>Акция «1+1»</h2>
        <p className="panel-sub">За каждую оплаченную модель покупатель выбирает одну в подарок. «2+1» в это время не действует, боксы идут по цене акции.</p>
        <div className="actions">
          <label className="switch"><input type="checkbox" checked={!!s.promo} disabled={s.promoAuto} onChange={e => { set({ promo: e.target.checked }); toast(e.target.checked ? "Акция «1+1» включена" : "Акция выключена, снова действует «2+1»"); }} /><span className="track" />Включить сейчас</label>
          <label className="check"><input type="checkbox" checked={!!s.promoAuto} onChange={e => { set({ promoAuto: e.target.checked }); toast(e.target.checked ? `Акция включится ${fmtDay(s.promoStart)} и закончится после ${fmtDay(s.promoEnd)}` : "Автовключение по датам отключено"); }} /><span>Включать автоматически по датам</span></label>
        </div>
        <div className="fgrid">
          <div className="f"><label htmlFor="pStart">Начало</label><input type="date" id="pStart" value={s.promoStart} onChange={e => e.target.value && set({ promoStart: e.target.value })} /></div>
          <div className="f"><label htmlFor="pEnd">Последний день</label><input type="date" id="pEnd" value={s.promoEnd} onChange={e => e.target.value && set({ promoEnd: e.target.value })} /><small>На сайте: «Акция до {fmtDay(s.promoEnd)}».</small>
            {s.promoEnd < s.promoStart && <span className="err">Последний день раньше начала.</span>}</div>
        </div>
      </section>
      <section className="panel"><h2>Кашпо и другие модели</h2>
        <p className="panel-sub">Цена за количество оплачиваемых моделей. Подарочные добавляются сверху.</p>
        <div className="price-grid">
          {[1, 2, 3, 4, 5, 6, 7].map(P => <PriceCell onSave={setPrice} key={P} k={"paid." + P} label={models(P)} val={pr.paid[P]} prov={isProv(P)} />)}
          <PriceCell onSave={setPrice} k="per8" label="от 8, за каждую" val={pr.per8} />
        </div>
        {8 * pr.per8 < +pr.paid[7] && <p className="err">Цена падает: 8 оплачиваемых моделей стоят {rub(8 * pr.per8)}, а 7 — {rub(pr.paid[7])}. Добавив ещё одну модель, покупатель заплатит меньше. «От 8» должно быть не меньше {rub(Math.ceil(pr.paid[7] / 8))} за модель.</p>}
        {pr.prov.length > 0 && <p className="note">Цен за {pr.prov.join(", ")} модели не было в задании, здесь стоят предварительные. Измените цену, и она станет согласованной.</p>}
      </section>
      <section className="panel"><h2>Боксы</h2>
        <p className="panel-sub">Боксы продаются по своей шкале: акции «1+1», подарки и скидка постоянным на них не действуют, промокоды — действуют. В полях «2 бокса» и «3 бокса» — сумма за все боксы: чтобы каждый стоил 600 ₽, укажите 600, 1 200 и 1 800.</p>
        <div className="price-grid">
          <PriceCell onSave={setPrice} k="box.1" label="1 бокс" val={pr.box[1]} /><PriceCell onSave={setPrice} k="box.2" label="2 бокса, сумма за оба" val={pr.box[2]} /><PriceCell onSave={setPrice} k="box.3" label="3 бокса, сумма за все" val={pr.box[3]} />
          <PriceCell onSave={setPrice} k="box4" label="от 4, за штуку" val={pr.box4} />
        </div>
      </section>
      <section className="panel"><h2>Проверка: что покажет корзина</h2>
        <p className="panel-sub">Сколько моделей оплачивается и сколько идёт в подарок, при каждом количестве.</p>
        <div className="tbl-wrap"><table className="tbl compact">
          <thead><tr><th>Выбрано</th><th className="r">«2+1»</th><th className="r">Цена</th><th className="r">«1+1»</th><th className="r">Цена</th></tr></thead>
          <tbody>{Array.from({ length: 12 }, (_, i) => i + 1).map(T => { const a = plantQuote(pr, T, false), b = plantQuote(pr, T, true); return (
            <tr key={T}><td>{models(T)}</td><td className="r mono">{a.P} + {a.G}</td><td className="r">{rub(a.price)}{a.prov ? "*" : ""}</td><td className="r mono">{b.P} + {b.G}</td><td className="r">{rub(b.price)}{b.prov ? "*" : ""}</td></tr>); })}</tbody>
        </table></div>
        {pr.prov.length > 0 && <p className="note">* предварительная цена</p>}
      </section>
    </>
  );
}

const ORDER_ST = { paid: ["Оплачен", ""], review: ["Оплачен", ""], revoked: ["Доступ закрыт", "off"], refunded: ["Возврат", "off"] };

export function AdminOrders() {
  const { s, byId, toast, loadAdmin, admin } = useStore();
  const [open, setOpen] = useState(null), [refund, setRefund] = useState(null), [busy, setBusy] = useState(false);
  const os = s.orders.slice().sort((a, b) => b.date - a.date);
  const rev = os.filter(o => o.status !== "refunded" && !o.test).reduce((a, o) => a + o.total, 0), tg = os.filter(o => o.ch === "tg").length;
  const nm = id => byId[id] ? byId[id].name : id;
  const act = async (id, action, msg) => {
    const { ok, data } = await api(`/api/admin/orders/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ action }) });
    toast(ok ? msg : data.error || "Не получилось");
    if (ok) await loadAdmin();
  };
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Заказы</h1></div>{admin?.pendingOrders > 0 && <span className="meta">ждут оплаты: {admin.pendingOrders}</span>}</div>
      <div className="stat-row">
        <div className="stat"><span>Заказов</span><b>{os.length}</b></div>
        <div className="stat"><span>Выручка</span><b>{rub(rev)}</b></div>
        <div className="stat"><span>Средний чек</span><b>{rub(os.length ? Math.round(rev / os.length) : 0)}</b></div>
        <div className="stat"><span>Через Telegram</span><b>{os.length ? Math.round(tg / os.length * 100) : 0}%</b></div>
      </div>
      {!os.length ? <div className="empty-state">Заказов пока нет. Они появятся здесь сразу после первой оплаты.</div> :
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Заказ</th><th>Дата</th><th>Покупатель</th><th>Модели</th><th className="r">Сумма</th><th>Скидка</th><th>Доступ</th><th></th></tr></thead>
        <tbody>{os.map(o => {
          const st = ORDER_ST[o.status || "paid"], used = Object.values(o.downloads || {}).reduce((a, b) => a + b, 0);
          return [
            <tr key={o.id}>
              <td className="mono">{o.id}<div className="meta"><span className="ch">{o.ch === "tg" ? "Telegram" : "Сайт"}</span>{o.test && <> <span className="tag test">тест</span></>}</div></td>
              <td style={{ whiteSpace: "nowrap" }}>{new Date(o.date).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
              <td>{o.tg || o.email}{o.tg && <div className="meta">{o.email}</div>}</td>
              <td title={o.items.map(nm).join(", ")}>{models(o.items.length)}<div className="meta">{(o.sets || []).length ? `набор: ${o.sets.join(", ")}` : o.items.slice(0, 2).map(nm).join(", ") + (o.items.length > 2 ? "…" : "")}</div></td>
              <td className="r">{rub(o.total)}</td>
              <td>{o.discount ? <>{o.discount.label}<div className="meta">−{rub(o.discount.amount)}</div></> : <span className="meta">—</span>}</td>
              <td><span className={"status-pill " + st[1]}>{st[0]}</span><div className="meta">скачано {used} раз</div></td>
              <td className="r"><button type="button" className="mini-btn" aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)}>Подробнее <ChevronDown size={13} /></button></td>
            </tr>,
            open === o.id && <tr key={o.id + "-d"} className="order-detail"><td colSpan={8}>
              <div className="od-grid">
                <div>
                  <b className="od-h">Позиции чека</b>
                  <table className="tbl compact"><tbody>{(o.lines || o.items.map(id => ({ id, price: 0 }))).map((l, i) => (
                    <tr key={i}><td>{nm(l.id)}{l.set ? <span className="meta"> · набор</span> : l.gift ? <span className="meta"> · подарок</span> : null}</td>
                      <td className="r">{rub(l.price)}</td><td className="r meta">скачано {(o.downloads || {})[l.id] || 0}</td></tr>))}</tbody></table>
                </div>
                <div>
                  <b className="od-h">Журнал скачиваний</b>
                  {(o.log || []).length ? <ul className="od-log">{o.log.slice(-8).reverse().map((e, i) => (
                    <li key={i}><span className="mono">{new Date(e.at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span> · {nm(e.id)} · {e.ip}<div className="meta">{e.ua}</div></li>))}</ul>
                    : <p className="meta">Ещё не скачивали.</p>}
                  {o.consents && <p className="meta" style={{ marginTop: 8 }}>Согласия при оформлении: оферта и обработка данных · {new Date(o.consents.at).toLocaleString("ru-RU")} · IP {o.consents.ip}</p>}
                  <div className="actions" style={{ marginTop: 10 }}>
                    {o.link && <a href={o.link} target="_blank" rel="noopener" className="mini-btn">Ссылка на заказ</a>}
                    {o.status === "refunded" ? null : o.status === "revoked"
                      ? <button type="button" className="mini-btn" onClick={() => act(o.id, "open", "Доступ открыт")}>Открыть доступ</button>
                      : <button type="button" className="mini-btn" style={{ color: "var(--danger)" }} onClick={() => act(o.id, "revoke", "Доступ к файлам закрыт")}>Закрыть доступ</button>}
                    <button type="button" className="mini-btn" onClick={() => act(o.id, "resend", "Ссылка на заказ отправлена покупателю")}>Отправить ссылку на заказ</button>
                    {o.status !== "refunded" && o.total > 0 && refund !== o.id && <button type="button" className="mini-btn" style={{ color: "var(--danger)" }} onClick={() => setRefund(o.id)}>Вернуть деньги</button>}
                  </div>
                  {refund === o.id && <div className="confirm"><span>Вернуть покупателю {rub(o.total)}{o.test ? " (тестовый заказ — деньги не списывались)" : ""} и закрыть доступ к файлам? Отменить возврат будет нельзя.</span>
                    <button type="button" className="btn danger" disabled={busy} onClick={async () => { setBusy(true); await act(o.id, "refund", "Возврат оформлен, покупателю отправлено письмо"); setBusy(false); setRefund(null); }}>{busy ? "Оформляем…" : "Вернуть"}</button>
                    <button type="button" className="btn" onClick={() => setRefund(null)}>Не возвращать</button></div>}
                </div>
              </div>
            </td></tr>,
          ];
        })}</tbody>
      </table></div>}
      <p className="note">Чеки формирует онлайн-касса сразу после оплаты. Сумма в чеке разложена по моделям: подарочные тоже получают долю. «Вернуть деньги» возвращает всю сумму заказа через банк и закрывает доступ к файлам; чек возврата касса пришлёт покупателю сама.</p>
    </>
  );
}

// ---------- Категории ----------
const blankCat = () => ({ id: "c-" + Date.now().toString(36), slug: "", name: "", single: "", gen: "", pricing: "plant", inMenu: true, desc: "", custom: true });

export function AdminCategories() {
  if (useSeoRole()) return <AdminSeoCategories />;
  return <AdminCategoriesFull />;
}
function AdminCategoriesFull() {
  const { s, set, cats, toast } = useStore();
  const [edit, setEdit] = useState(null);   // черновик категории
  const [err, setErr] = useState("");
  const [del, setDel] = useState(null);     // { id, to }
  const count = id => s.models.filter(m => m.category === id && !m.deleted).length;

  const upd = patch => setEdit(p => ({ ...p, ...patch }));
  const startNew = () => { setErr(""); setDel(null); setEdit(blankCat()); };
  const save = () => {
    const name = (edit.name || "").trim();
    if (!name) { setErr("Укажите название: оно видно в меню и на странице категории."); return; }
    let slug = edit.slug || slugify(name);
    const taken = new Set((s.categories || []).filter(c => c.id !== edit.id && !c.deleted).map(c => c.slug));
    for (let i = 2; taken.has(slug); i++) slug = slugify(name) + "-" + i;
    const single = (edit.single || "").trim() || name;
    const next = { ...edit, name, slug, single, gen: (edit.gen || "").trim() || single.toLowerCase() };
    const exists = (s.categories || []).some(c => c.id === next.id);
    if (!exists) next.order = Math.max(0, ...cats.map(c => c.order || 0)) + 1;
    set(p => ({
      categories: exists ? p.categories.map(c => c.id === next.id ? next : c) : [...p.categories, next],
      // ценовая группа моделей следует за категорией
      models: p.models.map(m => m.category === next.id ? { ...m, cat: next.pricing } : m),
    }));
    setEdit(null);
    toast(exists ? "Категория сохранена" : `Категория «${name}» добавлена`);
  };
  const move = (id, dir) => {
    const list = cats.map(c => c.id), i = list.indexOf(id), j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set(p => ({ categories: p.categories.map(c => ({ ...c, order: list.indexOf(c.id) + 1 })) }));
  };
  const remove = () => {
    const c = cats.find(x => x.id === del.id), n = count(c.id), to = cats.find(x => x.id === del.to);
    if (n && !to) { toast("Выберите, куда перенести модели"); return; }
    set(p => ({
      categories: p.categories.map(x => x.id === c.id ? { ...x, deleted: true } : x),
      models: n ? p.models.map(m => m.category === c.id ? { ...m, category: to.id, cat: to.pricing } : m) : p.models,
    }));
    setDel(null); setEdit(null);
    toast(n ? `Категория удалена, ${models(n)} перенесено в «${to.name}»` : "Категория удалена");
  };

  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Категории</h1></div>
        <button type="button" className="button button-dark" onClick={startNew}><Plus size={16} /> Добавить категорию</button></div>
      <p className="panel-sub">Категории видны в меню сайта и фильтрах каталога, у каждой своя страница для поисковиков. Порядок в меню меняется стрелками.</p>

      {edit && (
        <section className="panel" aria-label="Категория">
          <h2>{(s.categories || []).some(c => c.id === edit.id) ? "Изменить категорию" : "Новая категория"}</h2>
          <div className="fgrid">
            <div className="f"><label htmlFor="cName">Название в меню</label><input type="text" id="cName" value={edit.name} placeholder="Лотки для рассады" onChange={e => upd({ name: e.target.value })} />{err && <span className="err">{err}</span>}</div>
            <div className="f"><label htmlFor="cSingle">На карточке модели</label><input type="text" id="cSingle" value={edit.single} placeholder={edit.name || "Лоток для рассады"} onChange={e => upd({ single: e.target.value })} /></div>
            <div className="f"><label htmlFor="cGen">В заголовке «STL-модель …»</label><input type="text" id="cGen" value={edit.gen} placeholder="лотка для рассады" onChange={e => upd({ gen: e.target.value })} /><small>Для поисковиков: «Лоток «Капли» — STL-модель лотка для рассады».</small></div>
          </div>
          <div className="fgrid">
            <div className="f"><label htmlFor="cPricing">Цены</label>
              <select id="cPricing" value={edit.pricing === "box" ? "box" : edit.gifts === false ? "solo" : "plant"}
                onChange={e => upd({ pricing: e.target.value === "box" ? "box" : "plant", gifts: e.target.value !== "solo" })}>
                <option value="plant">Как кашпо: «2+1» и «1+1»</option>
                <option value="solo">Вне акций: каждая по цене одной модели</option>
                <option value="box">Как боксы: отдельные цены, без подарков</option>
              </select>
              <small>«Вне акций» — модели не бывают подарком, на них не действуют «2+1», «1+1» и промокоды.</small></div>
            <div className="f"><label htmlFor="cSlug">Адрес страницы</label><input type="text" id="cSlug" value={edit.slug} placeholder={slugify(edit.name || "category")} onChange={e => upd({ slug: slugify(e.target.value) })} /><small>/category/{edit.slug || slugify(edit.name || "category")}</small></div>
          </div>
          <div className="f"><label htmlFor="cDesc">Описание для страницы категории</label><textarea id="cDesc" value={edit.desc} placeholder="Пара предложений: что за модели, для чего, как печатаются. Попадает в поиск." onChange={e => upd({ desc: e.target.value })} /></div>
          <SeoFields title={edit.seoTitle} desc={edit.seoDesc} onChange={upd} idp="c"
            hintTitle={`${edit.name || "Категория"} — STL-модели для 3D-печати`} hintDesc="Описание категории" />
          <div className="actions">
            <label className="check"><input type="checkbox" checked={!!edit.inMenu} onChange={e => upd({ inMenu: e.target.checked })} /><span>Показывать в меню сайта</span></label>
          </div>
          <div className="actions">
            <button type="button" className="btn primary" onClick={save}>Сохранить</button>
            <button type="button" className="btn" onClick={() => setEdit(null)}>Отмена</button>
          </div>
        </section>
      )}

      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Порядок</th><th>Категория</th><th>Цены</th><th className="r">Моделей</th><th>В меню</th><th></th></tr></thead>
        <tbody>{cats.map((c, i) => (
          <tr key={c.id}>
            <td><div style={{ display: "flex", gap: 4 }}>
              <button type="button" className="mini-btn" disabled={!i} aria-label={`Поднять «${c.name}»`} onClick={() => move(c.id, -1)}><ArrowUp size={14} /></button>
              <button type="button" className="mini-btn" disabled={i === cats.length - 1} aria-label={`Опустить «${c.name}»`} onClick={() => move(c.id, 1)}><ArrowDown size={14} /></button></div></td>
            <td><b>{c.name}</b><div className="meta"><Link href={categoryHref(c)} className="text-link" style={{ fontSize: 12 }}>/category/{c.slug}</Link></div></td>
            <td>{c.pricing === "box" ? "Как боксы" : c.gifts === false ? "Вне акций" : "2+1 и 1+1"}</td>
            <td className="r">{count(c.id)}</td>
            <td><label className="switch"><input type="checkbox" checked={!!c.inMenu} aria-label={`Показывать «${c.name}» в меню`}
              onChange={e => set(p => ({ categories: p.categories.map(x => x.id === c.id ? { ...x, inMenu: e.target.checked } : x) }))} /><span className="track" /></label></td>
            <td className="r"><div style={{ display: "inline-flex", gap: 6 }}>
              <button type="button" className="mini-btn" onClick={() => { setErr(""); setDel(null); setEdit({ ...c }); }}>Изменить</button>
              <button type="button" className="mini-btn" style={{ color: "var(--danger)" }} onClick={() => { setEdit(null); setDel({ id: c.id, to: "" }); }}>Удалить</button></div></td>
          </tr>))}</tbody>
      </table></div>

      {del && (() => {
        const c = cats.find(x => x.id === del.id), n = count(del.id);
        return (
          <div className="confirm">
            <span>{n ? `В категории «${c.name}» ${models(n)}. Куда их перенести?` : `Удалить пустую категорию «${c.name}»?`}</span>
            {n > 0 && <select value={del.to} onChange={e => setDel({ ...del, to: e.target.value })} className="search" style={{ width: "auto" }} aria-label="Куда перенести модели">
              <option value="">Выберите категорию</option>
              {cats.filter(x => x.id !== c.id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>}
            <button type="button" className="btn danger" onClick={remove}>Удалить</button>
            <button type="button" className="btn" onClick={() => setDel(null)}>Оставить</button>
          </div>
        );
      })()}
      <p className="note">Пустые категории не показываются в меню и фильтрах сайта, пока в них нет моделей.</p>
    </>
  );
}

// ---------- Промокоды ----------
const blankCode = () => ({ id: "pc-" + Date.now().toString(36), code: "", type: "percent", value: 10, active: true, from: "", to: "", maxUses: 0, once: true, minTotal: 0, category: "", firstOnly: false, duringPromo: false, note: "" });

export function AdminPromo() {
  const { s, set, cats, toast } = useStore();
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState("");
  const list = (s.promoCodes || []).filter(c => !c.deleted);
  const uses = code => s.orders.filter(o => o.code && o.code.toUpperCase() === code.toUpperCase()).length;
  const upd = patch => setEdit(p => ({ ...p, ...patch }));
  const state = c => !c.active ? ["выключен", "off"] : c.to && today() > c.to ? ["истёк", "off"] : c.from && today() < c.from ? ["ещё не начался", "warn"] : c.maxUses && uses(c.code) >= c.maxUses ? ["закончился", "off"] : ["действует", ""];
  const save = () => {
    const code = (edit.code || "").trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[A-ZА-ЯЁ0-9_-]{3,20}$/.test(code)) { setErr("Код: 3–20 букв, цифр, «-» или «_»."); return; }
    if (list.some(c => c.id !== edit.id && c.code === code)) { setErr("Такой код уже есть."); return; }
    const v = Number(edit.value);
    if (!(v > 0) || (edit.type === "percent" && v >= 100)) { setErr(edit.type === "percent" ? "Процент от 1 до 99." : "Сумма больше нуля."); return; }
    const next = { ...edit, code, value: v, maxUses: Number(edit.maxUses) || 0, minTotal: Number(edit.minTotal) || 0 };
    set(p => ({ promoCodes: (p.promoCodes || []).some(c => c.id === next.id) ? p.promoCodes.map(c => c.id === next.id ? next : c) : [...(p.promoCodes || []), next] }));
    setEdit(null); toast(`Промокод ${code} сохранён`);
  };
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Промокоды</h1></div>
        <button type="button" className="button button-dark" onClick={() => { setErr(""); setEdit(blankCode()); }}><Plus size={16} /> Добавить промокод</button></div>
      <p className="panel-sub">Скидка по коду считается после подарков «2+1» / «1+1», на наборы не действует. С скидкой постоянного покупателя не суммируется — применяется большая.</p>
      {edit && (
        <section className="panel" aria-label="Промокод">
          <h2>{list.some(c => c.id === edit.id) ? `Промокод ${edit.code}` : "Новый промокод"}</h2>
          <div className="fgrid">
            <div className="f"><label htmlFor="pcCode">Код</label><input type="text" id="pcCode" value={edit.code} placeholder="LOLA10" onChange={e => upd({ code: e.target.value.toUpperCase() })} />{err && <span className="err">{err}</span>}</div>
            <div className="f"><label htmlFor="pcType">Скидка</label>
              <select id="pcType" value={edit.type} onChange={e => upd({ type: e.target.value })}><option value="percent">Процент</option><option value="fixed">Сумма в рублях</option></select></div>
            <div className="f"><label htmlFor="pcVal">{edit.type === "percent" ? "Процент" : "Сумма, ₽"}</label><input type="text" inputMode="numeric" id="pcVal" value={edit.value} onChange={e => upd({ value: e.target.value.replace(/[^0-9]/g, "") })} /></div>
          </div>
          <div className="fgrid">
            <div className="f"><label htmlFor="pcFrom">Действует с</label><input type="date" id="pcFrom" value={edit.from} onChange={e => upd({ from: e.target.value })} /><small>Пусто — сразу</small></div>
            <div className="f"><label htmlFor="pcTo">По (включительно)</label><input type="date" id="pcTo" value={edit.to} onChange={e => upd({ to: e.target.value })} /><small>Пусто — бессрочно</small></div>
            <div className="f"><label htmlFor="pcMax">Всего использований</label><input type="text" inputMode="numeric" id="pcMax" value={edit.maxUses || ""} placeholder="без лимита" onChange={e => upd({ maxUses: e.target.value.replace(/[^0-9]/g, "") })} /></div>
            <div className="f"><label htmlFor="pcMin">Заказ от, ₽</label><input type="text" inputMode="numeric" id="pcMin" value={edit.minTotal || ""} placeholder="любой" onChange={e => upd({ minTotal: e.target.value.replace(/[^0-9]/g, "") })} /></div>
            <div className="f"><label htmlFor="pcCat">Только для категории</label>
              <select id="pcCat" value={edit.category} onChange={e => upd({ category: e.target.value })}><option value="">Все модели</option>{cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          </div>
          <div className="f"><label htmlFor="pcNote">Заметка для себя</label><input type="text" id="pcNote" value={edit.note || ""} placeholder="Для подписчиков канала" onChange={e => upd({ note: e.target.value })} /></div>
          <div className="actions">
            <label className="check"><input type="checkbox" checked={!!edit.once} onChange={e => upd({ once: e.target.checked })} /><span>Один раз на покупателя</span></label>
            <label className="check"><input type="checkbox" checked={!!edit.firstOnly} onChange={e => upd({ firstOnly: e.target.checked })} /><span>Только первый заказ</span></label>
            <label className="check"><input type="checkbox" checked={!!edit.active} onChange={e => upd({ active: e.target.checked })} /><span>Включён</span></label>
          </div>
          <div className="actions"><button type="button" className="btn primary" onClick={save}>Сохранить</button><button type="button" className="btn" onClick={() => setEdit(null)}>Отмена</button></div>
        </section>
      )}
      {!list.length ? <div className="empty-state">Промокодов пока нет.</div> :
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Код</th><th>Скидка</th><th>Условия</th><th className="r">Использован</th><th>Статус</th><th></th></tr></thead>
        <tbody>{list.map(c => { const [t, cls] = state(c); return (
          <tr key={c.id}>
            <td><b className="mono" style={{ fontFamily: "var(--f-mono)" }}>{c.code}</b>{c.note && <div className="meta">{c.note}</div>}</td>
            <td>{c.type === "percent" ? `−${c.value}%` : `−${rub(c.value)}`}</td>
            <td className="meta">{[c.from && `с ${fmtDay(c.from)}`, c.to && `по ${fmtDay(c.to)}`, c.minTotal && `от ${rub(c.minTotal)}`, c.category && `«${cats.find(x => x.id === c.category)?.name || "?"}»`, c.once && "1 раз на покупателя", c.firstOnly && "первый заказ", c.duringPromo && "и во время 1+1"].filter(Boolean).join(" · ") || "без условий"}</td>
            <td className="r">{uses(c.code)}{c.maxUses ? ` из ${c.maxUses}` : ""}</td>
            <td><span className={"status-pill " + cls}>{t}</span></td>
            <td className="r"><div style={{ display: "inline-flex", gap: 6 }}>
              <button type="button" className="mini-btn" onClick={() => { setErr(""); setEdit({ ...c }); }}>Изменить</button>
              <button type="button" className="mini-btn" style={{ color: "var(--danger)" }} onClick={() => { set(p => ({ promoCodes: p.promoCodes.map(x => x.id === c.id ? { ...x, deleted: true } : x) })); toast(`Промокод ${c.code} удалён`); }}>Удалить</button></div></td>
          </tr>); })}</tbody>
      </table></div>}
    </>
  );
}

// ---------- Наборы ----------
const blankSet = () => ({ id: "s-" + Date.now().toString(36), name: "", desc: "", items: [], price: 0, active: true });

export function AdminBundles() {
  const { s, set, byId, toast } = useStore();
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState("");
  const list = (s.bundles || []).filter(b => !b.deleted);
  const all = s.models.filter(m => !m.deleted && !m.hidden);
  // Сколько стоили бы те же модели по обычным правилам — для сравнения
  const regular = items => quote({ ...s, cart: items, bundles: [], code: "", loyalty: { on: false }, orders: [] }, byId).total;
  const upd = patch => setEdit(p => ({ ...p, ...patch }));
  const save = () => {
    const name = (edit.name || "").trim();
    if (!name) { setErr("Укажите название набора."); return; }
    if (edit.items.length < 2) { setErr("В наборе должно быть хотя бы 2 модели."); return; }
    const price = Number(edit.price);
    if (!(price > 0)) { setErr("Укажите цену набора."); return; }
    const next = { ...edit, name, price };
    set(p => ({ bundles: (p.bundles || []).some(b => b.id === next.id) ? p.bundles.map(b => b.id === next.id ? next : b) : [...(p.bundles || []), next] }));
    setEdit(null); toast(`Набор «${name}» сохранён`);
  };
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Наборы</h1></div>
        <button type="button" className="button button-dark" onClick={() => { setErr(""); setEdit(blankSet()); }}><Plus size={16} /> Добавить набор</button></div>
      <p className="panel-sub">Набор — несколько моделей по фиксированной цене. Его модели не участвуют в «2+1», промокоды на набор не действуют. Если часть моделей покупатель уже купил, цена набора уменьшается пропорционально.</p>
      {edit && (
        <section className="panel" aria-label="Набор">
          <h2>{list.some(b => b.id === edit.id) ? `Набор «${edit.name}»` : "Новый набор"}</h2>
          <div className="fgrid">
            <div className="f"><label htmlFor="bName">Название</label><input type="text" id="bName" value={edit.name} placeholder="Неоновая серия" onChange={e => upd({ name: e.target.value })} />{err && <span className="err">{err}</span>}</div>
            <div className="f"><label htmlFor="bPrice">Цена набора, ₽</label><input type="text" inputMode="numeric" id="bPrice" value={edit.price || ""} onChange={e => upd({ price: e.target.value.replace(/[^0-9]/g, "") })} />
              {edit.items.length > 1 && <small>Без набора по «2+1»: {rub(regular(edit.items))}{edit.price && +edit.price >= regular(edit.items) ? " — набор не выгоднее, покупатели его не возьмут" : edit.price ? ` — выгода ${rub(regular(edit.items) - edit.price)}` : ""}</small>}</div>
          </div>
          <div className="f"><label htmlFor="bDesc">Описание</label><textarea id="bDesc" value={edit.desc} placeholder="Что объединяет модели" onChange={e => upd({ desc: e.target.value })} /></div>
          <div className="f"><span className="lbl">Модели в наборе · {edit.items.length}</span>
            <div className="pick-grid">{all.map(m => (
              <label key={m.id} className={"pick" + (edit.items.includes(m.id) ? " on" : "")}>
                <input type="checkbox" checked={edit.items.includes(m.id)} onChange={e => upd({ items: e.target.checked ? [...edit.items, m.id] : edit.items.filter(x => x !== m.id) })} />
                <span className="pick-art"><ModelArt m={m} uid={"pk-" + m.id} sizes="60px" /></span><span>{m.name}</span>
              </label>))}</div></div>
          <div className="actions"><label className="check"><input type="checkbox" checked={!!edit.active} onChange={e => upd({ active: e.target.checked })} /><span>Показывать в каталоге</span></label></div>
          <div className="actions"><button type="button" className="btn primary" onClick={save}>Сохранить</button><button type="button" className="btn" onClick={() => setEdit(null)}>Отмена</button></div>
        </section>
      )}
      {!list.length ? <div className="empty-state">Наборов пока нет.</div> :
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Набор</th><th>Модели</th><th className="r">Цена</th><th className="r">Без набора</th><th className="r">Продано</th><th>В каталоге</th><th></th></tr></thead>
        <tbody>{list.map(b => (
          <tr key={b.id}>
            <td><b>{b.name}</b>{b.desc && <div className="meta">{b.desc}</div>}</td>
            <td className="meta">{b.items.map(id => byId[id]?.name).filter(Boolean).join(", ")}</td>
            <td className="r">{rub(b.price)}</td>
            <td className="r meta">{rub(regular(b.items))}</td>
            <td className="r">{s.orders.filter(o => (o.sets || []).includes(b.name)).length}</td>
            <td><label className="switch"><input type="checkbox" checked={!!b.active} aria-label={`Показывать «${b.name}»`} onChange={e => set(p => ({ bundles: p.bundles.map(x => x.id === b.id ? { ...x, active: e.target.checked } : x) }))} /><span className="track" /></label></td>
            <td className="r"><div style={{ display: "inline-flex", gap: 6 }}>
              <button type="button" className="mini-btn" onClick={() => { setErr(""); setEdit({ ...b, items: [...b.items] }); }}>Изменить</button>
              <button type="button" className="mini-btn" style={{ color: "var(--danger)" }} onClick={() => { set(p => ({ bundles: p.bundles.map(x => x.id === b.id ? { ...x, deleted: true } : x), cart: p.cart.filter(x => x !== "set:" + b.id) })); toast(`Набор «${b.name}» удалён`); }}>Удалить</button></div></td>
          </tr>))}</tbody>
      </table></div>}
    </>
  );
}

// ---------- Покупатели ----------
// Список покупателей и ссылка для входа в их кабинет: отправить письмом (и в Telegram) или скопировать и переслать.
export function AdminCustomers() {
  const { toast } = useStore();
  const [items, setItems] = useState(null), [q, setQ] = useState(""), [busy, setBusy] = useState("");
  useEffect(() => { api("/api/admin/customers").then(r => setItems(r.ok ? r.data.items : [])); }, []);
  const act = async (c, action) => {
    setBusy(c.id + action);
    const { ok, data } = await api("/api/admin/customers", { method: "POST", body: JSON.stringify({ id: c.id, action }) });
    setBusy("");
    if (!ok) { toast(data.error || "Не получилось"); return; }
    if (action === "link") {
      try { await navigator.clipboard.writeText(data.link); toast("Ссылка для входа скопирована — она действует 3 дня"); }
      catch { window.prompt("Скопируйте ссылку для входа (действует 3 дня):", data.link); }
      return;
    }
    const sent = [data.mailed && `письмо на ${c.email}`, data.tg && "сообщение в Telegram"].filter(Boolean).join(" и ");
    toast(sent ? `Отправлено: ${sent}` : "Не получилось отправить — нажмите «Скопировать ссылку» и перешлите сами");
  };
  const needle = q.trim().toLowerCase();
  const list = (items || []).filter(c => !needle || [c.email, c.tg, ...(c.codes || [])].some(v => String(v || "").toLowerCase().includes(needle)));
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Покупатели</h1></div></div>
      <p className="panel-sub">Если покупатель не может войти в кабинет или не нашёл письмо, отправьте ему ссылку для входа или скопируйте её и перешлите в мессенджере. Ссылка действует 3 дня, после входа кабинет открыт на устройстве 90 дней.</p>
      <div className="promo-field" style={{ maxWidth: 420, margin: "0 0 14px" }}>
        <label htmlFor="cuQ" className="sr-only">Поиск покупателя</label>
        <input id="cuQ" type="search" placeholder="Email, Telegram или номер заказа" value={q} onChange={e => setQ(e.target.value)} style={{ textTransform: "none", fontFamily: "var(--f-body)", letterSpacing: 0 }} />
      </div>
      {!items ? <div className="skeleton">Загрузка…</div> : !list.length ? <div className="empty-state">{needle ? "Никого не нашли." : "Покупателей пока нет."}</div> :
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Покупатель</th><th>Заказы</th><th>Сумма</th><th>Последняя покупка</th><th></th></tr></thead>
          <tbody>{list.map(c => (
            <tr key={c.id}>
              <td>{c.email || "—"}{c.tg && <div className="meta">{c.tg}</div>}</td>
              <td>{c.paid ? c.paid : "—"}{c.codes?.length > 0 && <div className="meta">{c.codes.slice(0, 4).join(", ")}{c.codes.length > 4 ? "…" : ""}</div>}{c.pending > 0 && <div className="meta">ждут оплаты: {c.pending}</div>}</td>
              <td style={{ whiteSpace: "nowrap" }}>{c.spent ? rub(c.spent) : "—"}</td>
              <td style={{ whiteSpace: "nowrap" }}>{c.last ? new Date(c.last).toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
              <td><div className="cu-actions">
                <button type="button" className="mini-btn" disabled={!!busy || (!c.email && !c.tg)} onClick={() => act(c, "send")}>{busy === c.id + "send" ? "Отправляем…" : "Отправить ссылку для входа"}</button>
                <button type="button" className="mini-btn" disabled={!!busy} onClick={() => act(c, "link")}>{busy === c.id + "link" ? "…" : "Скопировать ссылку"}</button>
              </div></td>
            </tr>))}</tbody>
        </table></div>}
    </>
  );
}

// ---------- Письма и сообщения ----------
export function AdminOutbox() {
  const { admin, s, toast } = useStore();
  const [items, setItems] = useState(null), [stats, setStats] = useState(null);
  const [failed, setFailed] = useState(false), [again, setAgain] = useState("");
  const [to, setTo] = useState(""), [sending, setSending] = useState(false);
  const reload = (f = failed) => api("/api/admin/outbox" + (f ? "?failed=1" : "")).then(r => { setItems(r.ok ? r.data.items : []); setStats(r.ok ? r.data.stats : null); });
  useEffect(() => { reload(failed); }, [failed]); // eslint-disable-line react-hooks/exhaustive-deps
  // Письмо о заказе, которое не ушло, можно отправить ещё раз: сайт пришлёт ссылку на заказ заново
  const resend = async code => {
    setAgain(code);
    const { ok, data } = await api(`/api/admin/orders/${code}`, { method: "POST", body: JSON.stringify({ action: "resend" }) });
    setAgain("");
    toast(ok ? `Ссылка на заказ ${code} отправлена ещё раз` : data.error || "Не получилось отправить");
    reload();
  };
  const num = n => n.toLocaleString("ru-RU");
  const testMail = async e => {
    e.preventDefault();
    setSending(true);
    const { ok, data } = await api("/api/admin/test-mail", { method: "POST", body: JSON.stringify({ to: to || s.company?.email }) });
    setSending(false);
    toast(ok ? "Тестовое письмо отправлено — проверьте почту" : data.error || "Письмо не ушло");
    reload();
  };
  const sv = admin?.services || {};
  const link = t => t.replace(/https?:\/\/\S+/g, u => `\u0000${u}\u0000`).split("\u0000");
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Письма</h1></div></div>
      <section className="panel"><h2>Подключённые сервисы</h2>
        <div className="svc-grid">
          {[["Оплата", sv.payProvider === "tochka" ? "Точка Банк" : sv.payProvider === "yookassa" ? "ЮKassa" : "не подключена", !!sv.payProvider],
            ["Почта", sv.mail === "rusender" ? "RuSender (запасной — SMTP)" : sv.mail === "unisender" ? "Unisender Go" : sv.mail === "unisender-classic" ? "Unisender" : sv.mail === "smtp" ? "SMTP" : "только журнал", sv.mail !== "journal"],
            ["Файлы", sv.storage === "s3" ? "S3-хранилище" : "папка на сервере", sv.storage === "s3"],
            ["Telegram-бот", sv.telegram ? "подключён" : "нет токена", sv.telegram],
            ["База", sv.db === "postgres" ? "PostgreSQL" : "встроенная (для проверки)", sv.db === "postgres"]].map(([t, v, on]) => (
            <div key={t} className="stat"><span>{t}</span><b className={"svc " + (on ? "on" : "")}>{v}</b></div>))}
        </div>
        <p className="panel-sub">Что подключить и где взять ключи — в README, раздел «Рабочий режим».</p>
        {sv.mail && sv.mail !== "journal" && <form className="promo-field" style={{ margin: 0, maxWidth: 520 }} onSubmit={testMail}>
          <label htmlFor="tmTo" className="sr-only">Куда отправить тестовое письмо</label>
          <input id="tmTo" type="email" placeholder={s.company?.email || "ваш email"} value={to} onChange={e => setTo(e.target.value)} style={{ textTransform: "none", fontFamily: "var(--f-body)", letterSpacing: 0 }} />
          <button type="submit" className="mini-btn" disabled={sending || !(to || s.company?.email)}>{sending ? "Отправляем…" : "Отправить тестовое письмо"}</button>
        </form>}
      </section>
      {stats && <section className="panel"><h2>Доставка</h2>
        <div className="mail-stats">
          {[["email", "Письма"], ["telegram", "Сообщения бота"]].filter(([k]) => stats[k]).map(([k, t]) => (
            <div key={k} className="mail-stat"><b>{t}</b>
              {[["day", "За сутки"], ["week", "За неделю"]].map(([p, l]) => { const x = stats[k][p]; return (
                <div key={p} className="mail-row"><span>{l}</span>
                  <span className="ok">отправлено {num(x.ok)}</span>
                  <span className={x.fail ? "bad" : "zero"}>не отправлено {num(x.fail)}</span>
                  {k === "email" && x.via > 0 && <span className="via">из них через Яндекс {num(x.via)}</span>}
                </div>); })}
            </div>))}
        </div>
        <p className="panel-sub">«Через Яндекс» — письмо не принял основной сервис (RuSender), и оно ушло запасным путём. Яндекс может не пропустить письма на Gmail.</p>
      </section>}
      <div className="adm-filter" role="group" aria-label="Какие письма показать">
        <button type="button" className="category-tab" aria-pressed={!failed} onClick={() => setFailed(false)}>Все</button>
        <button type="button" className="category-tab" aria-pressed={failed} onClick={() => setFailed(true)}>Не отправленные{(stats?.email?.total.fail || 0) + (stats?.telegram?.total.fail || 0) ? ` · ${(stats.email?.total.fail || 0) + (stats.telegram?.total.fail || 0)}` : ""}</button>
      </div>
      <p className="panel-sub">{failed ? "Письма и сообщения, которые так и не дошли. Повторно отправленные, тестовые заказы и приветствия бота здесь не показываются." : "Каждое письмо покупателю и сообщение бота, последние 200. Ссылки из писем можно открыть отсюда."}</p>
      {!items ? <div className="skeleton">Загрузка…</div> : !items.length ? <div className="empty-state">{failed ? "Всё доставлено: неотправленных писем нет." : "Писем пока не было."}</div> :
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Когда</th><th>Кому</th><th>Тема и текст</th><th>Статус</th></tr></thead>
          <tbody>{items.map(m => (
            <tr key={m.id}>
              <td style={{ whiteSpace: "nowrap" }}>{new Date(m.at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
              <td>{m.recipient}<div className="meta">{m.channel === "telegram" ? "Telegram" : "email"}</div></td>
              <td style={{ whiteSpace: "pre-wrap", maxWidth: 520 }}>{m.subject && <b style={{ fontFamily: "var(--f-body)", fontWeight: 700, fontSize: 13 }}>{m.subject}<br /></b>}
                <span className="meta" style={{ whiteSpace: "pre-wrap" }}>{link(m.body).map((p, i) => /^https?:/.test(p) ? <a key={i} href={p} className="text-link" style={{ fontSize: 12 }} target="_blank" rel="noreferrer">{p.length > 60 ? p.slice(0, 60) + "…" : p}</a> : p)}</span></td>
              <td><span className={"status-pill " + (m.sent ? "" : "warn")}>{m.sent ? (m.error?.startsWith("ушло через SMTP") ? "отправлено через Яндекс" : "отправлено") : "не отправлено"}</span>
                {m.error && <div className="meta">{m.error}</div>}
                {!m.sent && m.channel === "email" && /^Заказ (L-\d+)/.test(m.subject || "") && (() => { const code = m.subject.match(/^Заказ (L-\d+)/)[1]; return (
                  <button type="button" className="mini-btn" style={{ marginTop: 6 }} disabled={again === code} onClick={() => resend(code)}>{again === code ? "Отправляем…" : "Отправить ещё раз"}</button>); })()}</td>
            </tr>))}</tbody>
        </table></div>}
    </>
  );
}


// ---------- Режим сеошника ----------
// Модели: список с отметками, у кого не заполнены описание и SEO, и правка только текстовых полей.
function AdminSeoModels() {
  const { s, cats } = useStore();
  const [q, setQ] = useState(""), [only, setOnly] = useState(false);
  const list = (s.models || []).filter(m => !m.deleted)
    .filter(m => !only || !m.desc?.trim())
    .filter(m => !q.trim() || [m.name, m.slug, ...(m.tags || [])].some(v => String(v || "").toLowerCase().includes(q.trim().toLowerCase())));
  const empty = (s.models || []).filter(m => !m.deleted && !m.desc?.trim()).length;
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Модели · тексты и SEO</h1></div></div>
      <p className="panel-sub">Здесь меняются только описание, метки и SEO-заголовок с описанием. Фото, файлы, цены и порядок — у владелицы магазина.</p>
      <div className="adm-filter" style={{ alignItems: "center" }}>
        <button type="button" className="category-tab" aria-pressed={!only} onClick={() => setOnly(false)}>Все</button>
        <button type="button" className="category-tab" aria-pressed={only} onClick={() => setOnly(true)}>Без описания · {empty}</button>
        <div className="promo-field" style={{ margin: 0, maxWidth: 320, flex: 1 }}>
          <label htmlFor="smQ" className="sr-only">Поиск модели</label>
          <input id="smQ" type="search" placeholder="Название или метка" value={q} onChange={e => setQ(e.target.value)} style={{ textTransform: "none", fontFamily: "var(--f-body)", letterSpacing: 0 }} />
        </div>
      </div>
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th></th><th>Модель</th><th>Описание</th><th>SEO</th><th></th></tr></thead>
        <tbody>{list.map(m => (
          <tr key={m.id}>
            <td style={{ width: 56 }}><div className="thumb"><ModelArt m={m} uid={"sm-" + m.id} /></div></td>
            <td><b>{m.name}</b><div className="meta">{kindName(m, cats)}{m.hidden ? " · скрыта" : ""}</div></td>
            <td>{m.desc?.trim() ? <span className="meta">{m.desc.trim().slice(0, 80)}{m.desc.trim().length > 80 ? "…" : ""}</span> : <span className="status-pill warn">нет</span>}</td>
            <td>{m.seoTitle || m.seoDesc ? <span className="status-pill">задано</span> : <span className="meta">авто</span>}</td>
            <td><Link href={`/admin/models/${m.id}`} className="mini-btn">Изменить</Link></td>
          </tr>))}</tbody>
      </table></div>
    </>
  );
}

function AdminSeoModel({ id }) {
  const { s, set, byId, cats, toast } = useStore();
  const router = useRouter();
  const src = byId[id];
  const [d, setD] = useState(() => (src ? { desc: src.desc || "", tags: src.tags || [], seoTitle: src.seoTitle || "", seoDesc: src.seoDesc || "" } : null));
  if (!src || src.deleted || !d) return <div className="empty">Модель не найдена. <Link href="/admin">К списку</Link></div>;
  const upd = patch => setD(p => ({ ...p, ...patch }));
  const save = () => {
    set(p => ({ models: p.models.map(m => (m.id === id ? { ...m, ...d } : m)) }));
    router.push("/admin");
    toast("Тексты сохранены.");
  };
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>{src.name}</h1></div><Link href="/admin" className="mini-btn">← К списку</Link></div>
      <section className="panel">
        <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 14 }}>
          <div className="thumb" style={{ width: 96, height: 96 }}><ModelArt m={src} uid={"se-" + id} /></div>
          <div><b>{src.name}</b><div className="meta">{kindName(src, cats)} · <Link href={`/models/${src.slug}`} target="_blank">страница на сайте</Link></div></div>
        </div>
        <div className="f"><label htmlFor="sDesc">Описание</label><textarea id="sDesc" rows={5} value={d.desc} placeholder="Пара предложений о модели: форма, размер, для чего. Видно на странице модели и в поиске." onChange={e => upd({ desc: e.target.value })} /></div>
        <div className="f"><label htmlFor="sTags">Метки для поиска</label><input type="text" id="sTags" value={(d.tags || []).join(", ")} placeholder="щупальца, рассада" onChange={e => upd({ tags: e.target.value.split(",").map(t => t.trim().toLowerCase()).filter(Boolean) })} /><small>Через запятую.</small></div>
        <SeoFields title={d.seoTitle} desc={d.seoDesc} onChange={upd} idp="sm" hintTitle={`${src.name} — STL-модель для 3D-печати`} hintDesc={d.desc || "Описание модели"} />
        <div className="actions"><button type="button" className="btn primary" onClick={save}>Сохранить</button><Link href="/admin" className="btn">Отмена</Link></div>
      </section>
    </>
  );
}

// Категории: только описание и SEO, правка сразу сохраняется автоматически
function AdminSeoCategories() {
  const { s, set, cats } = useStore();
  const upd = (id, patch) => set(p => ({ categories: p.categories.map(c => (c.id === id ? { ...c, ...patch } : c)) }));
  return (
    <>
      <div className="adm-h"><div><Eyebrow /><h1>Категории · тексты и SEO</h1></div></div>
      <p className="panel-sub">Описание показывается на странице категории и попадает в поиск. Изменения сохраняются сами.</p>
      {cats.map(c => (
        <section key={c.id} className="panel"><h2>{c.name}</h2>
          <div className="f"><label htmlFor={"scD" + c.id}>Описание для страницы категории</label><textarea id={"scD" + c.id} rows={3} value={c.desc || ""} onChange={e => upd(c.id, { desc: e.target.value })} /></div>
          <SeoFields title={c.seoTitle} desc={c.seoDesc} onChange={patch => upd(c.id, patch)} idp={"sc" + c.id} hintTitle={`${c.name} — STL-модели для 3D-печати`} hintDesc={c.desc || "Описание категории"} />
        </section>))}
    </>
  );
}
