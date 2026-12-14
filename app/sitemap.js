import { getArticles, getCategories, getModels } from "@/lib/server/catalog";
import { getRaffles } from "@/lib/server/repo";
import { SITE_URL } from "@/lib/site";
import { LEGAL_PAGES, LEGAL_VERSION } from "@/lib/legal";

export const revalidate = 3600;

export default async function sitemap() {
  const [list, cats, posts, raffles] = await Promise.all([getModels(), getCategories(), getArticles(), getRaffles()]);
  const published = raffles.filter(r => r.status !== "draft");
  const latest = list.reduce((a, m) => (m.updated > a ? m.updated : a), "2026-01-01");
  const img = m => (m.photos || []).filter(p => p.startsWith("/")).map(p => SITE_URL + p);
  return [
    { url: SITE_URL + "/", lastModified: latest, changeFrequency: "weekly", priority: 1, images: list.flatMap(img).slice(0, 20) },
    ...cats.filter(c => list.some(m => m.category === c.id)).map(c => ({
      url: `${SITE_URL}/category/${c.slug}`, lastModified: latest, changeFrequency: "weekly", priority: .9,
      images: list.filter(m => m.category === c.id).flatMap(img),
    })),
    ...list.map(m => ({ url: `${SITE_URL}/models/${m.slug}`, lastModified: m.updated, changeFrequency: "monthly", priority: .8, images: img(m) })),
    ...(list.some(m => m.free) ? [{ url: `${SITE_URL}/free`, lastModified: latest, changeFrequency: "weekly", priority: .8 }] : []),
    ...(posts.length ? [{ url: `${SITE_URL}/blog`, lastModified: posts[0].updated, changeFrequency: "weekly", priority: .6 }] : []),
    ...(published.length ? [{ url: `${SITE_URL}/raffles`, changeFrequency: "weekly", priority: .5 }] : []),
    ...published.map(r => ({ url: `${SITE_URL}/raffles/${r.slug}`, lastModified: r.drawnAt || undefined, changeFrequency: "weekly", priority: .5 })),
    ...posts.map(a => ({ url: `${SITE_URL}/blog/${a.slug}`, lastModified: a.updated, changeFrequency: "monthly", priority: .6,
      images: a.cover?.src?.startsWith("/") ? [SITE_URL + a.cover.src] : [] })),
    ...LEGAL_PAGES.filter(p => !p.hidden).map(p => ({ url: `${SITE_URL}/${p.slug}`, lastModified: LEGAL_VERSION, changeFrequency: "yearly", priority: .3 })),
  ];
}
