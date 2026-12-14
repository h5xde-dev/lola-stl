// Swagger закрыт паролем (Basic). Это не токен каталога: токен BunnySplit вводится уже внутри документации.
import { createHash, timingSafeEqual } from "node:crypto";
import { SITE_URL } from "../site.js";

const same = (a, b) => timingSafeEqual(createHash("sha256").update(String(a)).digest(), createHash("sha256").update(String(b)).digest());

export const swaggerConfigured = () => !!String(process.env.SWAGGER_PASSWORD || "").trim();

// ok | deny | unconfigured
export function checkSwaggerAuth(req) {
  const pass = String(process.env.SWAGGER_PASSWORD || "").trim();
  if (!pass) return "unconfigured";
  const user = String(process.env.SWAGGER_USER || "docs").trim();
  const m = (req.headers.get("authorization") || "").match(/^Basic\s+(\S+)$/i);
  if (!m) return "deny";
  let decoded = "";
  try { decoded = Buffer.from(m[1], "base64").toString("utf8"); } catch { return "deny"; }
  const i = decoded.indexOf(":");
  if (i < 0) return "deny";
  return same(decoded.slice(0, i), user) && same(decoded.slice(i + 1), pass) ? "ok" : "deny";
}

export function openApiSpec() {
  return {
    openapi: "3.0.3",
    info: {
      title: "lola.stl — каталог для BunnySplit",
      version: "1.0.0",
      description: [
        "Один GET отдаёт весь каталог. Повторная синхронизация идёт по полю id — дублей не будет.",
        "Заголовок запроса: Authorization: Bearer <токен>. Токен задаётся на сервере переменной BUNNYSPLIT_TOKEN и в эту страницу не вшит: введите его кнопкой Authorize.",
        "Ссылки на STL живут 7 дней и приходят внутри ответа. Бакет с файлами снаружи не открыт.",
        "В каталог попадают только опубликованные модели, у которых загружен файл.",
      ].join("\n\n"),
    },
    servers: [{ url: SITE_URL }],
    tags: [{ name: "Каталог", description: "Выгрузка товаров для BunnySplit" }],
    paths: {
      "/api/export/bunnysplit": {
        get: {
          tags: ["Каталог"],
          operationId: "exportCatalog",
          summary: "Каталог товаров",
          security: [{ bearerAuth: [] }],
          responses: {
            "200": {
              description: "Массив товаров. Пустой массив, если ни у одной модели нет файла.",
              content: {
                "application/json": {
                  schema: { type: "array", items: { $ref: "#/components/schemas/Product" } },
                  example: [{
                    id: "p01",
                    title: "Глубина",
                    description: "Скульптурное кашпо для 3D-печати.",
                    price: 700,
                    category: "Кашпо",
                    images: [`${SITE_URL}/media/example.jpg`],
                    files: [{ url: `${SITE_URL}/api/export/bunnysplit/file/<signed>`, name: "glubina.stl" }],
                  }],
                },
              },
            },
            "401": { description: "Нет заголовка Authorization: Bearer или токен неверный.", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
            "503": { description: "На сервере не задан BUNNYSPLIT_TOKEN.", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          },
        },
      },
      "/api/export/bunnysplit/file/{token}": {
        get: {
          tags: ["Каталог"],
          operationId: "downloadFile",
          summary: "Скачать файл модели",
          description: "Прямая ссылка из поля files[].url. Отдельный Bearer не нужен: доступ уже вписан в token. Ссылка живёт 7 дней с момента запроса каталога.",
          security: [],
          parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" }, description: "Подписанный фрагмент из files[].url" }],
          responses: {
            "200": { description: "Файл модели", content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
            "404": { description: "Файл не найден" },
            "410": { description: "Ссылка устарела — запросите каталог ещё раз" },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", description: "Секрет BUNNYSPLIT_TOKEN с сервера магазина" },
      },
      schemas: {
        Product: {
          type: "object",
          required: ["id", "title", "description", "price", "category", "images", "files"],
          properties: {
            id: { type: "string", description: "Стабильный id модели на lola.stl. По нему обновляют товар без дубля.", example: "p01" },
            title: { type: "string", description: "Название модели" },
            description: { type: "string", description: "Описание" },
            price: { type: "integer", description: "Цена одной модели в рублях, без копеек", example: 700 },
            category: { type: "string", description: "Название категории. Пустая строка, если категории нет.", example: "Кашпо" },
            images: { type: "array", items: { type: "string", format: "uri" }, description: "Прямые URL фото и рендеров" },
            files: { type: "array", items: { $ref: "#/components/schemas/ModelFile" }, description: "Файлы модели: STL, 3MF или ZIP" },
          },
        },
        ModelFile: {
          type: "object",
          required: ["url", "name"],
          properties: {
            url: { type: "string", format: "uri", description: "Прямая ссылка на скачивание, живёт 7 дней" },
            name: { type: "string", description: "Оригинальное имя файла", example: "glubina.stl" },
          },
        },
        Error: {
          type: "object",
          properties: { error: { type: "string" } },
        },
      },
    },
  };
}
