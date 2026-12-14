import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { verify } from "@/lib/server/auth";
import { localFile, openFile, s3Configured } from "@/lib/server/storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const expired = () => new Response("Ссылка устарела. Запросите каталог BunnySplit ещё раз.", {
  status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" },
});

// Прямое скачивание STL/ZIP из ответа каталога. Токен подписан при сборке JSON и живёт FILE_TTL.
async function serve(params) {
  const t = verify(decodeURIComponent((await params).token));
  if (!t?.key || t.purpose !== "bunnysplit-file") return expired();
  const name = t.filename || "model.stl";
  const headers = {
    "Content-Type": "application/octet-stream",
    "Cache-Control": "private, no-store",
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
  };
  if (s3Configured()) {
    const body = await openFile(t.key);
    // S3 Body — Node-поток или уже Web ReadableStream (зависит от SDK)
    const stream = typeof body?.getReader === "function" ? body
      : typeof body?.transformToWebStream === "function" ? body.transformToWebStream()
        : Readable.toWeb(body);
    return new Response(stream, { headers });
  }
  const path = await localFile(t.key);
  return new Response(Readable.toWeb(createReadStream(path)), { headers });
}

export async function GET(_req, ctx) {
  try { return await serve(ctx.params); }
  catch (e) {
    console.error("bunnysplit file:", e);
    return new Response("Файл не найден", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
