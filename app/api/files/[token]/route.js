import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { verify } from "@/lib/server/auth";
import { localFile, s3Configured } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

// Для HEAD — пустой поток вместо null: иначе Next.js убирает Content-Length, а по нему загрузчики узнают размер файла
const none = () => new ReadableStream({ start(c) { c.close(); } });
const expired = () => new Response("Ссылка устарела. Вернитесь в личный кабинет или откройте ссылку на заказ и нажмите «Скачать» ещё раз.", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" } });

// Выдача файла из локального хранилища по токену (когда S3 не подключён).
// Поддерживаются запросы части файла (Range): браузеры докачивают оборванную загрузку с нужного байта,
// а загрузчик Telegram качает частями. Без этого клиент получал файл с начала и склеивал его
// с уже скачанным — файлы выходили битыми или обрезанными.
async function serve(req, params, head) {
  if (s3Configured()) return new Response("Not found", { status: 404 });
  const t = verify(decodeURIComponent((await params).token));
  if (!t?.key) return expired();
  const path = await localFile(t.key);
  const { size, mtimeMs } = await stat(path);
  const base = {
    "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store", "Accept-Ranges": "bytes",
    "Last-Modified": new Date(mtimeMs).toUTCString(), ETag: `"${size.toString(36)}-${Math.floor(mtimeMs).toString(36)}"`,
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(t.filename || "model.stl")}`,
  };
  const range = req.headers.get("range");
  const ifRange = req.headers.get("if-range");
  const m = range && (!ifRange || ifRange === base.ETag || ifRange === base["Last-Modified"]) ? range.match(/^bytes=(\d*)-(\d*)$/) : null;
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
    const headers = { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) };
    return new Response(head ? none() : Readable.toWeb(createReadStream(path, { start, end })), { status: 206, headers });
  }
  return new Response(head ? none() : Readable.toWeb(createReadStream(path)), { headers: { ...base, "Content-Length": String(size) } });
}

export async function GET(req, ctx) { return serve(req, ctx.params, false); }
export async function HEAD(req, ctx) { return serve(req, ctx.params, true); }
