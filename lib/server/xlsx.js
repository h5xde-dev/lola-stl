// Простой генератор .xlsx без сторонних библиотек: xlsx — это ZIP с XML-файлами внутри.
// Листы: { name, note?, cols: [{ title, width?, fmt? }], rows: [[...]] }, fmt: "money" | "int" | "num" | "pct" | "datetime" | "date" | "text".
// Даты — объекты Date или ISO-строки, в файле они становятся настоящими датами Excel по московскому времени.
import archiver from "archiver";

const MSK = 3 * 36e5;
const STYLE = { head: 1, money: 2, int: 3, pct: 4, datetime: 5, date: 6, num: 7, text: 0 };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]))
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const colName = i => { let s = ""; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const serial = d => (+new Date(d) + MSK) / 864e5 + 25569;
// Имя листа: до 31 символа, без []:*?/\
const sheetName = (n, used) => {
  let s = String(n).replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Лист";
  for (let i = 2; used.has(s); i++) s = s.slice(0, 28) + " " + i;
  used.add(s); return s;
};

// Значение ячейки или { v, fmt } — свой формат для одной ячейки
function cell(v, ref, fmt) {
  if (v && typeof v === "object" && !(v instanceof Date) && "v" in v) { fmt = v.fmt || fmt; v = v.v; }
  if (v == null || v === "") return "";
  if ((fmt === "datetime" || fmt === "date") && !Number.isNaN(+new Date(v))) return `<c r="${ref}" s="${STYLE[fmt]}"><v>${serial(v)}</v></c>`;
  if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}" s="${STYLE[fmt] || 0}"><v>${v}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
}

function sheetXml({ cols, rows, note }) {
  const out = [];
  let r = 1;
  if (note) out.push(`<row r="${r}">${cell(note, "A" + r++)}</row>`);
  const head = r;
  out.push(`<row r="${r}">${cols.map((c, i) => `<c r="${colName(i)}${r}" t="inlineStr" s="1"><is><t>${esc(c.title)}</t></is></c>`).join("")}</row>`);
  r++;
  for (const row of rows) { out.push(`<row r="${r}">${row.map((v, i) => cell(v, colName(i) + r, cols[i]?.fmt)).join("")}</row>`); r++; }
  const widths = cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || Math.min(60, Math.max(10, c.title.length + 2))}" customWidth="1"/>`).join("");
  const last = colName(Math.max(0, cols.length - 1));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${widths}</cols><sheetData>${out.join("")}</sheetData>${rows.length ? `<autoFilter ref="A${head}:${last}${head + rows.length}"/>` : ""}</worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="5"><numFmt numFmtId="164" formatCode="#,##0 &quot;₽&quot;"/><numFmt numFmtId="165" formatCode="dd.mm.yyyy hh:mm"/><numFmt numFmtId="166" formatCode="dd.mm.yyyy"/><numFmt numFmtId="167" formatCode="#,##0"/><numFmt numFmtId="168" formatCode="0.0"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFEFF4"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="168" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export async function buildXlsx(sheets) {
  const used = new Set(), names = sheets.map(s => sheetName(s.name, used));
  const zip = archiver("zip", { zlib: { level: 6 } });
  const chunks = [];
  zip.on("data", c => chunks.push(c));
  const done = new Promise((res, rej) => { zip.on("end", res); zip.on("error", rej); });
  const add = (name, text) => zip.append(text, { name });
  add("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
  add("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  add("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>
${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>
<definedNames>${sheets.map((s, i) => s.rows.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(names[i]).replace(/'/g, "''")}'!$A$${s.note ? 2 : 1}:$${colName(Math.max(0, s.cols.length - 1))}$${(s.note ? 2 : 1) + s.rows.length}</definedName>` : "").join("")}</definedNames></workbook>`);
  add("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}
<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  add("xl/styles.xml", STYLES);
  sheets.forEach((s, i) => add(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)));
  zip.finalize();
  await done;
  return Buffer.concat(chunks);
}
