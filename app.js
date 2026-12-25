const CATS = { s: "الجنود", n: "صف الضباط", o: "الضباط" },
  TYPES = {
    other: "حالة عامة",
    leave: "إجازة (بتاريخين)",
    external: "مكان خارجي",
  };
const DEF = [
  ["موجود", "other"],
  ["مأمورية", "other"],
  ["إجازة", "leave"],
  ["إجازة مرضي", "leave"],
  ["حجز", "other"],
  ["مست", "other"],
];
const DX = ["phone", "job", "spec", "discharge", "notes"],
  TT = { ...CATS, d: "إدارة الأفراد" };
const ALL = [
  "serial",
  "mil",
  "rank",
  "name",
  "from",
  "to",
  "lastReturn",
  "status",
  "discharge",
  "job",
  "spec",
  "phone",
  "notes",
];
const L = {
  cat: "الفئة",
  phone: "رقم التليفون",
  serial: "الرقم التسلسلي",
  mil: "الرقم العسكري",
  rank: "الدرجة",
  name: "الاسم",
  from: "من",
  to: "إلى",
  lastReturn: "آخر عودة",
  status: "الحالة",
  discharge: "تاريخ التسريح",
  job: "الوظيفة",
  spec: "التخصص",
  notes: "ملاحظات",
};
const COLS = {
  d: ["cat", "rank", "name", "mil", "status", "lastReturn"],
  s: [
    "serial",
    "rank",
    "name",
    "from",
    "to",
    "lastReturn",
    "status",
    "discharge",
    "job",
    "spec",
    "notes",
  ],
  n: ["serial", "rank", "name", "from", "to", "lastReturn", "status", "notes"],
  o: ["serial", "rank", "name", "from", "to", "lastReturn", "status", "notes"],
};
let db,
  people = [],
  statuses = [],
  view = "dash",
  pcat = "s",
  alertTab = "active",
  setTab = "status",
  q = "",
  fs = "",
  sel = new Set(),
  drag,
  cur,
  curMode = "",
  formDirty = false,
  saving = false,
  sort,
  hist = [],
  readKeys = new Set(),
  prefs = { tables: {}, report: {} },
  bkinfo = {},
  dismissed = new Set(),
  bklist = [],
  dq = "",
  dcat = "",
  dst = "",
  bkOpen = false,
  bkBusy = false,
  svcRecords = [],
  svcEx = [],
  svcDraft = null,
  svcSet = { fairDays: 30 },
  svcTab = "today",
  svcAn = "30",
  svcAnFrom = "",
  svcAnTo = "",
  svcLogDay = "",
  svcLogPid = "",
  svcEditing = false,
  svcAnQ = "",
  bulkLeaveIds = [],
  bulkLeaveTo = "",
  edDraft = null,
  edDoc = "dash",
  edView = "s",
  edSelText = "title",
  edSelImg = "",
  edPage = 0,
  edDrag = null;
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const label = (k, c) =>
  k.startsWith("cf:")
    ? custDefs(c).find((x) => x.id === k.slice(3))?.name || ""
    : k === "rank"
      ? c === "d"
        ? "الرتبة / الدرجة"
        : c === "o"
          ? "الرتبة"
          : "الدرجة"
      : L[k];
const custDefs = (c) => prefs.tables?.[c]?.custom || [];
const vis = (c, k) =>
  prefs.tables?.[c]?.vis?.[k] ?? (COLS[c].includes(k) || k.startsWith("cf:"));
function cols(c, full) {
  const t = prefs.tables?.[c] || {},
    base = [
      ...COLS[c],
      ...(c === "d" ? DX : ALL).filter((k) => !COLS[c].includes(k)),
      ...custDefs(c).map((x) => "cf:" + x.id),
    ],
    o = [...new Set(t.order || [])].filter((k) => base.includes(k)),
    order = [...o, ...base.filter((k) => !o.includes(k))];
  return full ? order : order.filter((k) => vis(c, k));
}
const savePrefs = () => write((a, b, c, m) => m.put(prefs));
const sc = (id) =>
  st(id).color
    ? ` style="border-inline-start:8px solid ${esc(st(id).color)}"`
    : "";
const st = (id) =>
  statuses.find((s) => s.id === id) || { id, name: id, type: "other" };
const fmt = (iso, short) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return short ? `${d}/${m}` : `${d}/${m}/${y}`;
};
const normSearch = (v) =>
  String(v || "")
    .trim()
    .toLowerCase()
    .replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c));
const dateSearch = (iso, q) => {
  if (!iso || !q) return false;
  const qd = q.replace(/[-.]/g, "/");
  return (
    iso.includes(q) ||
    iso.replace(/-/g, "/").includes(qd) ||
    fmt(iso).includes(qd) ||
    fmt(iso, true).includes(qd)
  );
};
const personDateHit = (p, q) =>
  !!q &&
  (dateSearch(p.lastReturn, q) ||
    dateSearch(p.discharge, q) ||
    (st(p.status).type === "leave" &&
      (dateSearch(p.from, q) || dateSearch(p.to, q))));
function parse(v, short) {
  v = v.trim().replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c));
  if (!v) return "";
  const m = v.match(
    short
      ? /^(\d{1,2})\s*\/\s*(\d{1,2})$/
      : /^(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})$/,
  );
  if (!m) return null;
  const now = new Date();
  let y = short ? now.getFullYear() : +m[3];
  if (short && new Date(y, m[2] - 1, +m[1]) > now) y--;
  const t = new Date(y, m[2] - 1, +m[1]);
  if (t.getDate() !== +m[1] || t.getMonth() !== m[2] - 1) return null;
  return `${y}-${String(m[2]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
}

function openDB() {
  return new Promise((ok, no) => {
    const r = indexedDB.open("strength", 6);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains("personnel"))
        d.createObjectStore("personnel", { keyPath: "id" });
      if (!d.objectStoreNames.contains("meta"))
        d.createObjectStore("meta", { keyPath: "id" });
      if (!d.objectStoreNames.contains("backups")) {
        d.createObjectStore("backups", { keyPath: "id", autoIncrement: true });
        d.createObjectStore("bkdata", { keyPath: "id" });
      }
      if (!d.objectStoreNames.contains("history"))
        d.createObjectStore("history", { keyPath: "id", autoIncrement: true });
      if (!d.objectStoreNames.contains("svcRecords"))
        d.createObjectStore("svcRecords", { keyPath: "id" });
      if (!d.objectStoreNames.contains("svcExclusions"))
        d.createObjectStore("svcExclusions", { keyPath: "pid" });
      if (!d.objectStoreNames.contains("svcDrafts"))
        d.createObjectStore("svcDrafts", { keyPath: "date" });
      if (!d.objectStoreNames.contains("svcSettings"))
        d.createObjectStore("svcSettings", { keyPath: "id" });
      if (d.objectStoreNames.contains("statuses")) return;
      const s = d.createObjectStore("statuses", { keyPath: "id" });
      DEF.forEach(([n, type], i) => s.put({ id: n, name: n, type, order: i }));
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
function write(fn) {
  return new Promise((ok, no) => {
    const t = db.transaction(
      ["personnel", "statuses", "history", "meta"],
      "readwrite",
    );
    fn(
      t.objectStore("personnel"),
      t.objectStore("statuses"),
      t.objectStore("history"),
      t.objectStore("meta"),
    );
    t.oncomplete = () => {
      ok();
      abTouch();
    };
    t.onabort = () => {
      alert("تعذر الحفظ");
      no(t.error);
    };
  });
}
const stName = (id) => st(id).name;
function log(h, p, type, old, val) {
  if ((old || "") !== (val || ""))
    h.add({
      type,
      who: p.name || p.mil || "بدون اسم",
      pid: p.id || "",
      old: old || "",
      val: val || "",
      time: Date.now(),
    });
}
function back(o, n) {
  if (
    st(o.status).type === "leave" &&
    n.status === "موجود" &&
    n.to &&
    n.lastReturn === o.lastReturn
  )
    n.lastReturn = n.to;
}
const EF = [
  ["mil", "الرقم العسكري"],
  ["rank", "الرتبة / الدرجة"],
  ["name", "الاسم"],
  ["phone", "رقم التليفون"],
  ["lastReturn", "آخر عودة", 1],
  ["discharge", "تاريخ التسريح", 2],
  ["job", "الوظيفة"],
  ["spec", "التخصص"],
  ["notes", "الملاحظات"],
];
const dv = (v, t) => (t === 1 ? fmt(v, true) : t === 2 ? fmt(v) : v || "");
function logEdit(h, a, b) {
  for (const [k, l, t] of EF)
    log(h, b, "تعديل: " + l, dv(a[k], t), dv(b[k], t));
  for (const x of custDefs(b.cat))
    log(h, b, "تعديل: " + x.name, a.cf?.[x.id] || "", b.cf?.[x.id] || "");
}
const bulkLog = (h, type, n, val = "") =>
  n > 1 && h.add({ type, who: `${n} أفراد`, old: "", val, time: Date.now() });
const sysLog = (type, val) =>
  write((_, __, h) =>
    h.add({ type, who: "النظام", old: "", val, time: Date.now() }),
  );
function logP(h, a, b) {
  log(
    h,
    b,
    st(a.status).type === "external" || st(b.status).type === "external"
      ? "تغيير المكان"
      : "تغيير الحالة",
    a.status && stName(a.status),
    b.status && stName(b.status),
  );
  for (const [k, t] of [
    ["from", "بداية الإجازة"],
    ["to", "نهاية الإجازة"],
  ])
    log(h, b, t, fmt(a[k]), fmt(b[k]));
}
function near(dm, old, after) {
  const m = dm.match(/^(\d{1,2})\/(\d{1,2})$/),
    y = new Date().getFullYear();
  const list = [-4, -3, -2, -1, 0, 1, 2, 3, 4]
    .map((i) => parse(`${m[1]}/${m[2]}/${y + i}`))
    .filter(Boolean);
  if (after) return list.find((d) => d >= after);
  if (old) {
    const k = parse(`${m[1]}/${m[2]}/${old.slice(0, 4)}`);
    if (k) return k;
  }
  return list.sort(
    (a, b) =>
      Math.abs(new Date(a) - Date.now()) - Math.abs(new Date(b) - Date.now()),
  )[0];
}
// يوم/شهر فقط؛ السنة محفوظة داخليًا
function leaveDate(text, p, k, from) {
  text = text
    .trim()
    .replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c))
    .replace(/\s/g, "");
  if (!text) return "";
  if (
    p[k] &&
    text === fmt(p[k], true) &&
    (k === "from" || !from || p[k] >= from)
  )
    return p[k];
  if (!/^\d{1,2}\/\d{1,2}$/.test(text)) return null;
  return near(text, p[k], k === "to" ? from : "") || null;
}
function leaveRange(fromText, toText, p) {
  const a = (fromText || "").trim(),
    b = (toText || "").trim(),
    fr = leaveDate(a, p, "from");
  if (fr === null) return { err: "تاريخ غير صحيح: يوم/شهر" };
  const to = leaveDate(b, p, "to", fr);
  if (to === null) return { err: "تاريخ غير صحيح: يوم/شهر" };
  if (fr && to && to < fr)
    return { err: "تاريخ «إلى» لا يمكن أن يسبق تاريخ «من»" };
  if (a && b) {
    const x = leaveDate(a, {}, "from"),
      y = leaveDate(b, {}, "to");
    if (x && y && y < x)
      return { err: "تاريخ «إلى» لا يمكن أن يسبق تاريخ «من»" };
  }
  return { fr, to };
}
const rawAll = (n) =>
  new Promise((ok) => {
    const r = db.transaction(n).objectStore(n).getAll();
    r.onsuccess = () => ok(r.result);
  });
const all = (n) =>
  new Promise((ok) => {
    const r = db.transaction(n).objectStore(n).getAll();
    r.onsuccess = () => ok(r.result.sort((a, b) => a.order - b.order));
  });
async function refresh() {
  people = await all("personnel");
  hist = await all("history");
  const meta = await all("meta");
  readKeys = new Set(meta.find((m) => m.id === "read")?.keys || []);
  prefs = meta.find((m) => m.id === "prefs") || {
    id: "prefs",
    tables: {},
    report: {},
  };
  bkinfo = meta.find((m) => m.id === "bkinfo") || { id: "bkinfo" };
  dismissed = new Set(meta.find((m) => m.id === "dismissed")?.keys || []);
  bklist = (await rawAll("backups")).sort((a, b) => b.time - a.time);
  svcRecords = await rawAll("svcRecords");
  svcEx = await rawAll("svcExclusions");
  svcDraft =
    (await rawAll("svcDrafts")).find((x) => x.date === svcToday()) || null;
  svcSet = {
    fairDays:
      (await rawAll("svcSettings")).find((x) => x.id === "main")?.fairDays ||
      30,
  };
  if (prefs.print?.stamp) {
    delete prefs.print.stamp;
    await savePrefs();
  }
  statuses = await all("statuses");
  const empty = people.filter((p) => !p.status);
  if (empty.length) {
    empty.forEach((p) => (p.status = "موجود"));
    await write((s) => empty.forEach((p) => s.put(p)));
  }
  render();
}

function counts() {
  return statuses.map((s) => {
    const c = { s: 0, n: 0, o: 0 };
    people.filter((p) => p.status === s.id).forEach((p) => c[p.cat]++);
    return [
      s.id === "موجود" ? "موجودين" : s.name,
      c.s,
      c.n,
      c.s + c.n,
      c.o,
      c.s + c.n + c.o,
    ];
  });
}
const RC = [
  ["s", "الجنود", 1],
  ["n", "صف الضباط", 2],
  ["r", "إجمالي درجات", 3],
  ["o", "الضباط", 4],
  ["t", "الإجمالي", 5],
];
const rvis = () => true;
function reportRows() {
  const rows = counts(),
    sum = [1, 2, 3, 4, 5].map((i) => rows.reduce((a, r) => a + r[i], 0)),
    list = [];
  rows.forEach((r, i) => {
    const s = statuses[i];
    list.push({ k: s.id, r, s });
    if (s.id === "موجود")
      list.push({ k: "_out", r: ["خارج", ...sum.map((v, j) => v - r[j + 1])] });
  });
  const o = prefs.report?.rows || [],
    pos = (x) => {
      const i = o.indexOf(x.k);
      return i < 0 ? 1e9 : i;
    };
  return { list: list.sort((a, b) => pos(a) - pos(b)), sum };
}
function report() {
  const { list, sum } = reportRows(),
    btn = (v, cat, st) =>
      `<button type="button" class="lnk" data-a="gocount" data-cat="${cat}" data-st="${esc(st)}">${v}</button>`;
  return `<h1>${esc(pageCfg().title || "تقرير العددي")}</h1><div class="bar"><button class="p" data-a="pview">🖨️ طباعة التقرير (معاينة)</button><button data-a="rrows">⚙️ تخصيص الصفوف</button></div>${people.length ? "" : "<p>لا يوجد أفراد بعد. أضف الأفراد من صفحات الفئات.</p>"}
<table><thead><tr><th>الحالة</th>${RC.map((c) => `<th>${c[1]}</th>`).join("")}</tr></thead>
<tbody>${list
    .map(({ k, r, s }) => {
      const st = k === "_out" ? "__out" : s.id;
      return `<tr class="${k === "موجود" ? "present" : k === "_out" ? "diff" : ""}"><td ${s?.color ? `style="border-inline-start:8px solid ${esc(s.color)}"` : ""}>${esc(r[0])}</td>${RC.map((c) => `<td>${btn(r[c[2]], c[0], st)}</td>`).join("")}</tr>`;
    })
    .join("")}</tbody>
<tfoot><tr><td>مجموع القوة</td>${RC.map((c) => `<td>${btn(sum[c[2] - 1], c[0], "")}</td>`).join("")}</tr></tfoot></table>`;
}
function goCount(cat, st) {
  if ($("dialog").open) $("dialog").close();
  q = fs = "";
  sort = null;
  sel.clear();
  dq = "";
  dcat = "";
  dst = "";
  pcat = cat === "o" ? "o" : cat === "n" ? "n" : "s";
  if (["s", "n", "o"].includes(cat)) {
    view = cat;
    fs = st;
  } else {
    view = "d";
    dcat = cat === "r" ? "sn" : "sno";
    dst = st;
  }
  render();
}
function rowsUI() {
  const { list } = reportRows();
  return `<h3>تخصيص ترتيب الصفوف</h3>${list.map((x, i) => `<div class="row" data-row="${esc(x.k)}"><span class="grow">${esc(x.r[0])}</span><button type="button" data-a="rup" ${i ? "" : "disabled"}>↑</button><button type="button" data-a="rdown" ${i < list.length - 1 ? "" : "disabled"}>↓</button></div>`).join("")}<p><button type="button" data-a="close">إغلاق</button></p>`;
}
async function moveRow(k, step) {
  prefs.report = prefs.report || {};
  const o = reportRows().list.map((x) => x.k),
    i = o.indexOf(k),
    j = i + step;
  if (i < 0 || j < 0 || j >= o.length) return;
  [o[i], o[j]] = [o[j], o[i]];
  prefs.report.rows = o;
  try {
    await savePrefs();
  } catch (e) {
    alert("تعذّر حفظ التخصيص: " + (e?.message || e));
  }
  render();
  if ($("#f [data-row]")) $("#f").innerHTML = rowsUI();
}
const POSTS = ["ظابط نوبتجي", "مساعد ظابط نوبتجي", "حكمدار الخدمة"];
let dutyMap = {};
const dname = (x, i) => {
  const r = i === 2 ? (x.rank || "").replace(/جندي/g, "عريف مجند") : x.rank;
  return (
    [r, x.name]
      .map((v) => (v || "").trim())
      .filter(Boolean)
      .join(" / ") ||
    x.mil ||
    "بدون اسم"
  );
};
function duty() {
  const d = prefs.duty || [];
  dutyMap = {};
  return `<table class="duty"><tbody>${POSTS.map((t, i) => {
    const p = people.find((x) => x.id === d[i]);
    let cell;
    if (p)
      cell = `<span class="who">${esc(dname(p, i))}</span><button type="button" class="np" data-a="dclr" data-i="${i}" aria-label="إزالة">×</button>`;
    else {
      const m = (dutyMap[i] = {}),
        opts = people
          .map((x) => {
            let l = `${dname(x, i)} — ${CATS[x.cat]}${x.mil ? " — " + x.mil : ""}`;
            if (m[l]) l += ` (${x.id.slice(0, 4)})`;
            m[l] = x.id;
            return `<option value="${esc(l)}">`;
          })
          .join("");
      cell = `<input class="np" data-dsel="${i}" list="dd${i}" placeholder="ابحث عن فرد…" autocomplete="off"><datalist id="dd${i}">${opts}</datalist><button type="button" class="np" data-a="dadd" data-i="${i}">إضافة</button>`;
    }
    return `<tr><td>${t}</td><td>${cell}</td></tr>`;
  }).join("")}</tbody></table>`;
}
async function setDuty(i, id) {
  const d = [...(prefs.duty || [])];
  d[i] = id;
  prefs.duty = d;
  await savePrefs();
  render();
}
const CATOPTS = [
  ["", "كل الفئات"],
  ["s", "الجنود"],
  ["n", "صف الضباط"],
  ["o", "الضباط"],
  ["sn", "الجنود + صف الضباط"],
  ["sno", "الجنود + صف الضباط + الضباط"],
];
const inDcat = (p, dc) =>
  !dc ||
  (dc === "sno"
    ? true
    : dc === "sn"
      ? ["s", "n"].includes(p.cat)
      : p.cat === dc);
const matchSt = (p, v) =>
  !v || (v === "__out" ? p.status !== "موجود" : p.status === v);
const dlist = () => {
  const q = dq.trim(),
    nq = normSearch(q);
  return people
    .filter(
      (p) =>
        inDcat(p, dcat) &&
        matchSt(p, dst) &&
        ([p.name, p.mil, p.rank, st(p.status).name, p.phone]
          .join(" ")
          .includes(q) ||
          personDateHit(p, nq)),
    )
    .sort(
      (a, b) =>
        "snoz".indexOf(a.cat) - "snoz".indexOf(b.cat) || a.order - b.order,
    );
};
const dcell = (p, k) =>
  k === "cat"
    ? CATS[p.cat]
    : k === "status"
      ? `<select data-ist="${p.id}"${sc(p.status)}>${options(p.status)}</select>`
      : k === "lastReturn"
        ? leave(p)
          ? `من <bdi>${fmt(p.from, true)}</bdi> إلى <bdi>${fmt(p.to, true)}</bdi>`
          : `<bdi>${fmt(p.lastReturn, true)}</bdi>`
        : k === "discharge"
          ? `<bdi>${fmt(p.discharge)}</bdi>`
          : esc(p[k]);
const drows = () =>
  dlist()
    .map(
      (p) =>
        `<tr data-id="${p.id}">${cols("d")
          .map((k) => `<td>${dcell(p, k)}</td>`)
          .join(
            "",
          )}<td><button data-a="edit" data-id="${p.id}">التفاصيل</button></td></tr>`,
    )
    .join("") ||
  `<tr><td colspan="${cols("d").length + 1}">${people.length ? "لا توجد نتائج مطابقة" : "لا توجد سجلات"}</td></tr>`;
function dfilter() {
  if (!$("#db")) return;
  $("#db").innerHTML = drows();
  $("#dn").textContent = `العدد: ${dlist().length} من ${people.length}`;
}
const pm =
  () => `<section class="pm"><h2>إدارة الأفراد</h2><div class="bar"><input id="dq" type="search" placeholder="بحث: الاسم، الرقم العسكري، الرتبة، الحالة، المكان" value="${esc(dq)}"><select id="dcat">${CATOPTS.map(([k, v]) => `<option value="${k}" ${k === dcat ? "selected" : ""}>${v}</option>`).join("")}</select><select id="dst"><option value="">كل الحالات والأماكن</option>${dst === "__out" ? '<option value="__out" selected>خارج (غير موجود)</option>' : ""}${statusOpts(dst)}</select><select id="nc" aria-label="فئة الفرد الجديد">${Object.entries(
    CATS,
  )
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join(
      "",
    )}</select><button class="p" data-a="addp">إضافة فرد</button><button data-a="cust" data-tb="d">⚙️ تخصيص الأعمدة</button><span id="dn"></span></div>
<table><thead><tr>${cols("d")
    .map(
      (k) =>
        `<th>${k === "lastReturn" ? "آخر عودة / الإجازة" : label(k, "d")}</th>`,
    )
    .join(
      "",
    )}<th>إجراءات</th></tr></thead><tbody id="db"></tbody></table></section>`;
function custUI(c) {
  const o = cols(c, true);
  return `<h3>تخصيص أعمدة: ${TT[c]}</h3><div id="cu" data-c="${c}">${o
    .map((k, i) => {
      const cu = k.startsWith("cf:");
      return `<div class="row" data-k="${esc(k)}"><input type="checkbox" data-a="cvis" ${vis(c, k) ? "checked" : ""} aria-label="إظهار"> ${cu ? `<input class="cn2" value="${esc(label(k, c))}">` : `<span class="grow">${label(k, c)}</span>`}<button type="button" data-a="cup" ${i ? "" : "disabled"}>↑</button><button type="button" data-a="cdown" ${i < o.length - 1 ? "" : "disabled"}>↓</button>${cu ? '<button type="button" data-a="cdel">حذف</button>' : ""}</div>`;
    })
    .join("")}</div>
${c === "d" ? "" : '<div class="row"><input id="ncn" placeholder="اسم عمود جديد"><button type="button" data-a="cadd">إضافة عمود</button></div>'}<p><button type="button" data-a="creset">استعادة الافتراضي</button> <button type="button" data-a="close">إغلاق</button></p>`;
}
const rcustUI = () =>
  `<h3>تخصيص أعمدة التقرير</h3>${RC.map((c) => `<div class="row"><input type="checkbox" data-a="rvis" data-k="${c[0]}" ${rvis(c[0]) ? "checked" : ""}> <span class="grow">${c[1]}</span></div>`).join("")}<p><button type="button" data-a="close">إغلاق</button></p>`;
async function pref(c, fn) {
  prefs.tables = prefs.tables || {};
  const t = (prefs.tables[c] = prefs.tables[c] || {});
  fn(t);
  try {
    await savePrefs();
  } catch (e) {
    alert("تعذّر حفظ التخصيص: " + (e?.message || e));
  }
  render();
  if ($("#f #cu")) $("#f").innerHTML = custUI(c);
}
async function colAction(a, t) {
  const row = t.closest("[data-k]"),
    c = $("#cu")?.dataset.c,
    k = row?.dataset.k;
  if (!c) return;
  if (a === "cadd") {
    const name = $("#ncn").value.trim();
    if (!name) return alert("أدخل اسم العمود");
    if (cols(c, true).some((x) => label(x, c) === name))
      return alert("الاسم مستخدم");
    const id = crypto.randomUUID().slice(0, 8);
    return pref(c, (x) => {
      (x.custom = x.custom || []).push({ id, name });
      x.order = [...new Set([...cols(c, true), "cf:" + id])];
      (x.vis = x.vis || {})["cf:" + id] = true;
    });
  }
  if (a === "creset") {
    if (
      !confirm(
        "استعادة ترتيب الأعمدة وإظهارها الافتراضي؟ لن تُحذف الأعمدة المخصصة.",
      )
    )
      return;
    return pref(c, (x) => {
      x.order = [];
      x.vis = Object.fromEntries(
        (x.custom || []).map((d) => ["cf:" + d.id, true]),
      );
    });
  }
  if (a === "cvis")
    return pref(c, (x) => {
      (x.vis = x.vis || {})[k] = t.checked;
    });
  if (a === "cup" || a === "cdown")
    return pref(c, (x) => {
      const o = cols(c, true),
        i = o.indexOf(k),
        j = i + (a === "cup" ? -1 : 1);
      if (i < 0 || j < 0 || j >= o.length) return;
      [o[i], o[j]] = [o[j], o[i]];
      x.order = o;
    });
  if (a === "cdel") {
    if (!k.startsWith("cf:")) return;
    if (!confirm(`حذف العمود «${label(k, c)}» وكل القيم المحفوظة فيه؟`)) return;
    const id = k.slice(3),
      upd = people
        .filter((p) => p.cat === c && p.cf && id in p.cf)
        .map((p) => {
          const cf = { ...p.cf };
          delete cf[id];
          return { ...p, cf };
        });
    await write((s) => upd.forEach((p) => s.put(p)));
    await pref(c, (x) => {
      x.custom = x.custom.filter((d) => d.id !== id);
      x.order = (x.order || []).filter((o) => o !== k);
      delete x.vis?.[k];
    });
    await refresh();
    $("#f").innerHTML = custUI(c);
  }
}
const shown = () => {
  const nq = normSearch(q);
  return people.filter(
    (p) =>
      p.cat === view &&
      matchSt(p, fs) &&
      ([
        p.name,
        p.mil,
        p.rank,
        st(p.status).name,
        p.phone,
        p.job,
        p.spec,
        p.notes,
        ...Object.values(p.cf || {}),
      ]
        .join(" ")
        .includes(q) ||
        personDateHit(p, nq)),
  );
};
const leave = (p) => st(p.status).type === "leave";
function cell(p, k, list) {
  if (k.startsWith("cf:")) return esc(p.cf?.[k.slice(3)]);
  if (k === "serial")
    return `<span class="h" draggable="${!sort}" title="${sort ? "أوقف الترتيب لتفعيل السحب" : "اسحب لإعادة الترتيب"}" aria-label="سحب">☰</span> ${list.indexOf(p) + 1}`;
  if (k === "status")
    return `<select data-ist="${p.id}" aria-label="الحالة"${sc(p.status)}>${options(p.status)}</select>`;
  if (k === "from" || k === "to")
    return leave(p)
      ? `<input data-lv="${k}" data-id="${p.id}" aria-label="${L[k]}" value="${fmt(p[k], true)}" placeholder="يوم/شهر">`
      : '<span class="muted">—</span>';
  if (k === "lastReturn") return `<bdi>${fmt(p.lastReturn, true)}</bdi>`;
  if (k === "discharge") return `<bdi>${fmt(p.discharge)}</bdi>`;
  return esc(p[k]);
}
const tds = (p, k, list) => `<td>${cell(p, k, list)}</td>`;
const SORTABLE = [
  "name",
  "rank",
  "lastReturn",
  "status",
  "from",
  "to",
  "job",
  "discharge",
];
function th(k, t) {
  return SORTABLE.includes(k)
    ? `<th data-sort="${k}" title="ترتيب">${t} ${sort?.k === k ? (sort.d > 0 ? "▲" : "▼") : "↕"}</th>`
    : `<th>${t}</th>`;
}
const head = () =>
  `<tr><th><input type="checkbox" id="all" aria-label="تحديد الكل"></th>${cols(
    view,
  )
    .map((k) => th(k, label(k, view)))
    .join("")}<th>إجراءات</th></tr>`;
const sortKey = (p) =>
  sort.k === "status"
    ? st(p.status).name
    : sort.k === "from"
      ? leave(p)
        ? p.from
        : ""
      : sort.k === "to"
        ? leave(p)
          ? p.to
          : ""
        : p[sort.k];
const groupByStatus = (list) => {
  const rank = new Map(statuses.map((s, i) => [s.id, i])),
    r = (p) => (rank.has(p.status) ? rank.get(p.status) : statuses.length);
  return list
    .map((p, i) => ({ p, i }))
    .sort((a, b) => r(a.p) - r(b.p) || a.i - b.i)
    .map((x) => x.p);
};
function sorted(a) {
  if (!sort) return groupByStatus(a);
  return a.sort((x, y) => {
    const u = sortKey(x) || "",
      v = sortKey(y) || "";
    return !u || !v ? !u - !v : u.localeCompare(v, "ar") * sort.d;
  });
}
function rows() {
  const v = sorted(shown());
  return (
    v
      .map(
        (p) =>
          `<tr data-id="${p.id}"><td><input type="checkbox" data-s="${p.id}" ${sel.has(p.id) ? "checked" : ""}></td>${cols(
            view,
          )
            .map((k) => tds(p, k, v))
            .join(
              "",
            )}<td><button data-a="edit" data-id="${p.id}">التفاصيل</button> <button data-a="del" data-id="${p.id}">حذف</button></td></tr>`,
      )
      .join("") ||
    `<tr><td colspan="${cols(view).length + 2}">${people.some((p) => p.cat === view) ? "لا توجد نتائج مطابقة للبحث" : "لا توجد سجلات. اضغط «إضافة فرد»"}</td></tr>`
  );
}
const grp = (v, l, t) => {
  const x = statuses.filter((s) => (s.type === "external") === t);
  return x.length ? `<optgroup label="${l}">${options(v, x)}</optgroup>` : "";
};
const statusOpts = (v) =>
  grp(v, "الحالات", false) + grp(v, "الأماكن الخارجية", true);
const options = (v, list = statuses) =>
  list
    .map(
      (s) =>
        `<option value="${esc(s.id)}" ${s.id === v ? "selected" : ""}>${esc(s.name)}</option>`,
    )
    .join("");
function table() {
  return `<h1>${CATS[view]}</h1><div class="bar"><button class="p" data-a="add">إضافة فرد</button><button data-a="print">🖨️ طباعة</button><button data-a="cust">⚙️ تخصيص الأعمدة</button><input id="q" placeholder="بحث" value="${esc(q)}"><select id="fs"><option value="">كل الحالات</option>${fs === "__out" ? '<option value="__out" selected>خارج (غير موجود)</option>' : ""}${statusOpts(fs)}</select><button data-a="bulk" title="حذف المحدد" aria-label="حذف المحدد">🗑️ <span id="sc"></span></button><span id="bs" hidden><select id="bst" aria-label="الحالة الجديدة">${options("موجود")}</select><button class="p" data-a="bstatus">تغيير حالة المحدد</button></span><span id="n"></span></div>
<table class="pt"><thead>${head()}</thead><tbody>${rows()}</tbody></table>`;
}
function marks() {
  const v = shown(),
    a = $("#all");
  $("#sc").textContent = sel.size;
  $("#bs").hidden = sel.size < 2;
  $("#n").textContent = `العدد: ${v.length} | المحدد: ${sel.size}`;
  $("[data-a=bulk]").disabled = !sel.size;
  a.checked = v.length > 0 && sel.size === v.length;
  a.indeterminate = sel.size > 0 && sel.size < v.length;
}
function filter() {
  const ids = new Set(shown().map((p) => p.id));
  sel = new Set([...sel].filter((i) => ids.has(i)));
  $("thead").innerHTML = head();
  $("tbody").innerHTML = rows();
  marks();
}

const field = (n, t, v, x = "") =>
  `<label ${x}>${t}<input name="${n}" value="${esc(v)}"></label>`;
const custom = (f) =>
  `<div class="cf" data-c="${f.id}"><div class="row"><input class="cn" placeholder="اسم الحقل" value="${esc(f.name)}"><button type="button" data-a="delf" aria-label="حذف الحقل">🗑️</button></div><input class="cv" aria-label="قيمة الحقل" value="${esc(f.value)}"></div>`;
const personLog = (p) =>
  [...hist]
    .reverse()
    .filter((h) =>
      h.pid ? h.pid === p.id : h.who === (p.name || p.mil || "بدون اسم"),
    );
const infoRow = (l, v) =>
  `<tr><th>${l}</th><td>${v === "" || v == null ? "—" : v}</td></tr>`;
function logTable(list, empty) {
  return `<table><thead><tr><th>العملية</th><th>الفرد</th><th>السابق</th><th>الجديد</th><th>الوقت</th></tr></thead><tbody>${list.map((h) => `<tr><td>${esc(h.type)}</td><td>${esc(h.who)}</td><td>${esc(h.old) || "—"}</td><td>${esc(h.val) || "—"}</td><td>${new Date(h.time).toLocaleString("ar-EG")}</td></tr>`).join("") || `<tr><td colspan="5">${empty}</td></tr>`}</tbody></table>`;
}
function detailsView(p) {
  const c = p.cat,
    stt = st(p.status),
    cust = custDefs(c)
      .map((x) => infoRow(esc(x.name), esc(p.cf?.[x.id])))
      .join(""),
    legacy = (p.custom || [])
      .map((f) => infoRow(esc(f.name), esc(f.value)))
      .join(""),
    recent = personLog(p).slice(0, 5);
  return `<h2>تفاصيل الفرد <small>(${CATS[c]})</small></h2>
<table class="info"><tbody>
${infoRow("الاسم", esc(p.name))}
${infoRow(label("rank", c), esc(p.rank))}
${infoRow(L.mil, esc(p.mil))}
${infoRow(L.phone, esc(p.phone))}
${infoRow("الحالة", `<span class="stbadge"${stt.color ? ` style="border-inline-start:8px solid ${esc(stt.color)}"` : ""}>${esc(stt.name)}</span>`)}
${infoRow("بيانات الإجازة", `من <bdi>${fmt(p.from, true) || "—"}</bdi> إلى <bdi>${fmt(p.to, true) || "—"}</bdi>`)}
${infoRow(L.lastReturn, fmt(p.lastReturn, true))}
${infoRow(L.discharge, fmt(p.discharge))}
${infoRow(L.job, esc(p.job))}
${infoRow(L.spec, esc(p.spec))}
${infoRow(L.notes, esc(p.notes))}
${cust}${legacy}
</tbody></table>
<h3>سجل التحركات المرتبط بالفرد</h3>
${logTable(recent, "لا توجد تغييرات مسجلة لهذا الفرد")}
<div class="bar dact"><button type="button" class="p" data-a="editform" data-id="${p.id}">تعديل</button><button type="button" data-a="statusform" data-id="${p.id}">تغيير الحالة</button><button type="button" data-a="plog" data-id="${p.id}">عرض السجل</button><button type="button" data-a="close">إغلاق</button></div>`;
}
function editForm(p, isNew) {
  const c = p.cat;
  return `<h2>${isNew ? "إضافة فرد" : "تعديل بيانات الفرد"} <small>(${CATS[c]})</small></h2><form id="pf" novalidate>
${field("name", "الاسم الكامل", p.name)}
${field("rank", label("rank", c), p.rank)}
${field("mil", L.mil, p.mil)}
${field("phone", L.phone, p.phone)}
<label>الحالة<select name="status">${options(p.status)}</select></label>
<div id="lv">${field("from", "من (يوم/شهر)", fmt(p.from, true))}${field("to", "إلى (يوم/شهر)", fmt(p.to, true))}</div>
${field("lastReturn", "آخر عودة (يوم/شهر)", fmt(p.lastReturn, true))}
${field("discharge", "تاريخ التسريح (يوم/شهر/سنة)", fmt(p.discharge))}
${field("job", L.job, p.job)}${field("spec", L.spec, p.spec)}${field("notes", L.notes, p.notes)}${custDefs(
    c,
  )
    .map((x) => field("cf:" + x.id, esc(x.name), p.cf?.[x.id]))
    .join("")}
<div id="cf">${(p.custom || []).map(custom).join("")}</div>
<p class="err" role="alert"></p>
<div class="bar dact"><button class="p" type="submit" name="act" value="save">حفظ</button><button type="submit" name="act" value="new">حفظ وإضافة جديد</button><button type="button" data-a="cancelform">إلغاء</button><button type="button" data-a="clearform">مسح البيانات</button></div></form>`;
}
function statusForm(p) {
  const on = st(p.status).type === "leave";
  return `<h2>تغيير الحالة <small>(${esc(p.name || p.mil || "بدون اسم")})</small></h2><form id="sf" novalidate>
<label>الحالة الجديدة<select name="status">${options(p.status)}</select></label>
<div id="qlv" ${on ? "" : "hidden"}>${field("from", "من (يوم/شهر)", fmt(p.from, true))}${field("to", "إلى (يوم/شهر)", fmt(p.to, true))}</div>
<p class="err" role="alert"></p>
<div class="bar dact"><button type="submit" class="p">حفظ</button><button type="button" data-a="backdet" data-id="${p.id}">إلغاء</button></div></form>`;
}
function toggle() {
  const s = $("#pf select[name=status]");
  if (!s) return;
  const lv = $("#lv");
  if (lv) lv.hidden = st(s.value).type !== "leave";
}
function bulkLeaveForm(n, to) {
  return `<h2>تغيير حالة ${n} أفراد إلى «${esc(st(to).name)}»</h2><form id="bf" novalidate>
${field("from", "من (يوم/شهر)", "")}${field("to", "إلى (يوم/شهر)", "")}
<p class="err" role="alert"></p>
<div class="bar dact"><button type="submit" class="p">تأكيد</button><button type="button" data-a="close">إلغاء</button></div></form>`;
}
function openBulkLeave(to) {
  const dlg = $("dialog");
  if (dlg.open && $("#bf")) return;
  const ids = [...sel];
  if (ids.length < 2 || !to) return;
  bulkLeaveIds = ids;
  bulkLeaveTo = to;
  curMode = "bulkleave";
  formDirty = false;
  $("#f").innerHTML = bulkLeaveForm(ids.length, to);
  if (!dlg.open) {
    dlg.className = "";
    dlg.showModal();
  }
  const i = $("#bf input[name=from]");
  if (i) i.focus();
}
function toggleQuick() {
  const s = $("#sf select[name=status]");
  if (!s) return;
  const lv = $("#qlv");
  if (lv) lv.hidden = st(s.value).type !== "leave";
}
function openDetails(id) {
  const p = people.find((x) => x.id === id);
  if (!p) {
    alert("الفرد غير موجود");
    return;
  }
  cur = p;
  curMode = "details";
  formDirty = false;
  $("#f").innerHTML = detailsView(p);
  const dlg = $("dialog");
  dlg.className = "";
  if (!dlg.open) dlg.showModal();
}
function openEdit(p, isNew) {
  cur = { ...p };
  curMode = isNew ? "add" : "edit";
  formDirty = false;
  $("#f").innerHTML = editForm(cur, isNew);
  toggle();
  const dlg = $("dialog");
  dlg.className = "";
  if (!dlg.open) dlg.showModal();
}
function openStatusForm(p) {
  cur = p;
  curMode = "status";
  formDirty = false;
  $("#f").innerHTML = statusForm(p);
  toggleQuick();
  const dlg = $("dialog");
  if (!dlg.open) {
    dlg.className = "";
    dlg.showModal();
  }
}
function openPersonLog(p) {
  cur = p;
  curMode = "log";
  formDirty = false;
  $("#f").innerHTML =
    `<h2>سجل تحركات: ${esc(p.name || p.mil || "بدون اسم")}</h2>${logTable(personLog(p), "لا توجد تغييرات مسجلة لهذا الفرد")}<div class="bar dact"><button type="button" data-a="backdet" data-id="${p.id}">رجوع للتفاصيل</button><button type="button" data-a="close">إغلاق</button></div>`;
  const dlg = $("dialog");
  if (!dlg.open) {
    dlg.className = "";
    dlg.showModal();
  }
}
function tryClose() {
  if (
    $("dialog").open &&
    $("#pf") &&
    formDirty &&
    !confirm("توجد تغييرات غير محفوظة. هل تريد الإغلاق دون حفظ؟")
  )
    return;
  $("dialog").close();
}
function clearForm() {
  const f = $("#pf");
  if (!f) return;
  if (!confirm("مسح بيانات النموذج؟")) return;
  f.querySelectorAll("input").forEach((i) => {
    if (i.type !== "checkbox" && !i.classList.contains("cn")) i.value = "";
  });
  f.querySelectorAll("select").forEach((s) => {
    if (s.name === "status") s.value = "موجود";
  });
  toggle();
  formDirty = true;
  const e = f.querySelector(".err");
  if (e) e.textContent = "";
}
async function save(act) {
  if (saving) return;
  const f = $("#pf");
  if (!f) return;
  const d = Object.fromEntries(new FormData(f)),
    p = { ...cur },
    err = (m) => {
      const e = $(".err");
      if (e) e.textContent = m;
    },
    isLeave = st(d.status).type === "leave";
  for (const k in d) d[k] = (d[k] || "").trim();
  d.cf = { ...(p.cf || {}) };
  for (const k of Object.keys(d))
    if (k.startsWith("cf:")) {
      d.cf[k.slice(3)] = d[k];
      delete d[k];
    }
  if (d.mil && people.some((x) => x.id !== p.id && x.mil === d.mil))
    return err("الرقم العسكري مسجل لفرد آخر");
  if (isLeave) {
    d.from = leaveDate(d.from, p, "from");
    if (d.from !== null) d.to = leaveDate(d.to, p, "to", d.from);
  } else {
    delete d.from;
    delete d.to;
  }
  d.lastReturn =
    d.lastReturn === fmt(p.lastReturn, true)
      ? p.lastReturn || ""
      : parse(d.lastReturn, true);
  d.discharge = parse(d.discharge);
  if ([d.from, d.to, d.lastReturn, d.discharge].includes(null))
    return err("تاريخ غير صحيح");
  d.custom = $$("#cf [data-c]").map((r) => ({
    id: r.dataset.c,
    name: r.querySelector(".cn").value.trim(),
    value: r.querySelector(".cv").value.trim(),
  }));
  const n = { ...p, ...d },
    old = people.find((x) => x.id === p.id);
  back(old || {}, n);
  saving = true;
  f.querySelectorAll("button[type=submit]").forEach((b) => (b.disabled = true));
  try {
    if (old)
      await write((s, _, h) => {
        s.put(n);
        logP(h, old, n);
        logEdit(h, old, n);
      });
    else
      await write((s, _, h) => {
        s.put(n);
        log(
          h,
          n,
          "إضافة فرد",
          "",
          `${CATS[n.cat]}${n.rank ? " / " + n.rank : ""}`,
        );
      });
    await refresh();
    hist = await all("history");
  } catch (e) {
    saving = false;
    f.querySelectorAll("button[type=submit]").forEach(
      (b) => (b.disabled = false),
    );
    return err("تعذر الحفظ: " + e.message);
  }
  saving = false;
  if (act === "new") {
    const np = {
      id: crypto.randomUUID(),
      cat: p.cat,
      status: "موجود",
      order: Math.max(0, ...people.map((x) => x.order || 0)) + 1,
    };
    openEdit(np, true);
    const s = $("#pf")?.querySelector("[name=name]");
    if (s) s.focus();
    return;
  }
  formDirty = false;
  $("dialog").close();
  await refresh();
}
async function saveQuick() {
  if (saving) return;
  const f = $("#sf");
  if (!f) return;
  const d = Object.fromEntries(new FormData(f)),
    old = people.find((x) => x.id === cur.id);
  if (!old) return;
  const err = (m) => {
    const e = f.querySelector(".err");
    if (e) e.textContent = m;
  };
  const n = { ...old, status: (d.status || "").trim() },
    isLeave = st(n.status).type === "leave";
  if (isLeave) {
    const r = leaveRange(d.from, d.to, old);
    if (r.err) return err(r.err);
    n.from = r.fr;
    n.to = r.to;
  } else {
    delete n.from;
    delete n.to;
  }
  saving = true;
  f.querySelectorAll("button[type=submit]").forEach((b) => (b.disabled = true));
  try {
    back(old, n);
    await write((s, _, h) => {
      s.put(n);
      logP(h, old, n);
    });
    await refresh();
    hist = await all("history");
  } catch (e) {
    saving = false;
    err("تعذر الحفظ: " + e.message);
    return;
  }
  saving = false;
  openDetails(n.id);
}
async function inline(id, k, el) {
  const old = people.find((p) => p.id === id),
    n = { ...old };
  if (k === "status") n.status = el.value;
  else {
    const v = leaveDate(el.value, old, k, k === "to" ? old.from : "");
    if (v === null) {
      alert("تاريخ غير صحيح: يوم/شهر");
      el.value = fmt(old[k], true);
      return;
    }
    n[k] = v;
    if (k === "from" && v && n.to && n.to < v)
      n.to = near(fmt(n.to, true), "", v);
  }
  back(old, n);
  await write((s, _, h) => {
    s.put(n);
    logP(h, old, n);
  });
  if (k === "status") return refresh();
  Object.assign(old, n);
  alerts();
  hist = await all("history");
  $$(`[data-id="${id}"][data-lv]`).forEach(
    (i) => (i.value = fmt(n[i.dataset.lv], true)),
  );
}
async function clearLog() {
  if (!confirm("مسح سجل التحركات بالكامل؟ لا يمكن التراجع عن هذه العملية."))
    return;
  await write((_, __, h) => h.clear());
  await refresh();
}
let hq = "",
  ht = "",
  hp = "";
const OPS = [
  "إضافة",
  "تعديل",
  "حذف",
  "تغيير الحالة / المكان",
  "تواريخ الإجازة",
  "نسخ احتياطي واستعادة",
  "أخرى",
];
const opGroup = (t) =>
  t.startsWith("تعديل")
    ? "تعديل"
    : t.startsWith("إضافة")
      ? "إضافة"
      : t.startsWith("حذف")
        ? "حذف"
        : t.startsWith("تغيير")
          ? "تغيير الحالة / المكان"
          : t.includes("الإجازة")
            ? "تواريخ الإجازة"
            : t.includes("نسخ")
              ? "نسخ احتياطي واستعادة"
              : "أخرى";
const hPersons = () => {
  const m = new Map(),
    names = new Set();
  people.forEach((p) => {
    const n = p.name || p.mil || "بدون اسم";
    m.set(p.id, n);
    names.add(n);
  });
  [...hist].reverse().forEach((h) => {
    if (h.pid) {
      if (!m.has(h.pid)) m.set(h.pid, h.who);
    } else if (
      h.who &&
      h.who !== "النظام" &&
      !/^\d+ أفراد$/.test(h.who) &&
      !names.has(h.who)
    )
      m.set("who:" + h.who, h.who);
  });
  return [...m.entries()];
};
const hrows = () => {
  const q = hq.trim(),
    v = [...hist]
      .reverse()
      .map((h) => ({ h, t: new Date(h.time).toLocaleString("ar-EG") }))
      .filter(
        ({ h, t }) =>
          (!ht || opGroup(h.type) === ht) &&
          (!hp ||
            (hp.startsWith("who:")
              ? h.pid
                ? ""
                : h.who === hp.slice(4)
              : h.pid === hp)) &&
          (!q || [h.type, h.who, h.old, h.val, t].join(" ").includes(q)),
      );
  return (
    v
      .map(
        ({ h, t }) =>
          `<tr><td>${esc(h.type)}</td><td>${esc(h.who)}${h.pid ? ` <small class="muted">#${esc(h.pid.slice(0, 6))}</small>` : ""}</td><td>${esc(h.old) || "—"}</td><td>${esc(h.val) || "—"}</td><td>${t}</td></tr>`,
      )
      .join("") ||
    `<tr><td colspan="5">${hist.length ? "لا توجد نتائج مطابقة" : "لا توجد تغييرات بعد"}</td></tr>`
  );
};
function history() {
  return `<h1>سجل التحركات</h1><div class="bar"><input id="hq" type="search" placeholder="بحث في السجل" value="${esc(hq)}"><select id="ht" aria-label="نوع العملية"><option value="">كل العمليات</option>${OPS.map((o) => `<option value="${esc(o)}" ${o === ht ? "selected" : ""}>${esc(o)}</option>`).join("")}</select><select id="hp" aria-label="الفرد"><option value="">كل الأفراد</option>${hPersons()
    .map(
      ([id, n]) =>
        `<option value="${esc(id)}" ${id === hp ? "selected" : ""}>${esc(n)}</option>`,
    )
    .join(
      "",
    )}</select><button data-a="clear" ${hist.length ? "" : "disabled"}>مسح سجل التحركات</button><span class="hint">عدد السجلات: ${hist.length}</span></div><table><thead><tr><th>العملية</th><th>الفرد</th><th>السابق</th><th>الجديد</th><th>الوقت</th></tr></thead><tbody id="hb">${hrows()}</tbody></table>`;
}
let assignMap = {};
function locations() {
  const ext = statuses.filter((s) => s.type === "external"),
    h = '<select hidden><option value="external">x</option></select>';
  assignMap = {};
  return (
    `<h1>الأماكن الخارجية</h1><div class="page"><div class="row" data-st=""><input placeholder="اسم مكان جديد">${h}<button class="p" data-a="sst">إضافة مكان</button><button data-a="print">🖨️ طباعة</button></div></div>` +
    (ext
      .map((s, i) => {
        const ps = people
            .filter((p) => p.status === s.id)
            .sort(
              (a, b) =>
                "onsz".indexOf(a.cat) - "onsz".indexOf(b.cat) ||
                a.order - b.order,
            ),
          m = (assignMap[s.id] = {});
        const opts = people
          .filter((p) => p.status !== s.id)
          .map((p) => {
            let l = svcPickLabel(p);
            if (m[l]) l += ` (${p.id.slice(0, 4)})`;
            m[l] = p.id;
            return `<option value="${esc(l)}">`;
          })
          .join("");
        return `<section class="loc"><div class="row" data-st="${esc(s.id)}"><input class="ln" value="${esc(s.name)}">${h}<button data-a="sst">حفظ</button><button data-a="dst">حذف</button><b>العدد: ${ps.length}</b></div>
<table><thead><tr><th>الرقم التسلسلي</th><th>الرتبة / الدرجة</th><th>الاسم</th><th>آخر عودة</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>${ps.map((p, idx) => `<tr><td>${idx + 1}</td><td>${esc(p.rank)}</td><td>${esc(p.name)}</td><td><bdi>${fmt(p.lastReturn, true)}</bdi></td><td><select data-ist="${p.id}">${options(p.status)}</select></td><td><button data-a="edit" data-id="${p.id}">التفاصيل</button></td></tr>`).join("") || '<tr><td colspan="6">لا يوجد أفراد في هذا المكان</td></tr>'}</tbody></table>
<div class="bar"><input class="pick" data-asel list="dl${i}" placeholder="ابحث عن فرد لنقله إلى هذا المكان…" autocomplete="off" aria-label="بحث عن فرد"><datalist id="dl${i}">${opts}</datalist><button data-a="assign" data-id="${esc(s.id)}">نقل إلى هنا</button></div></section>`;
      })
      .join("") || "<p>لا توجد أماكن بعد. أضف مكانًا أعلاه.</p>")
  );
}
const PD = {
  logo: { w: 30, align: "center" },
  head: { w: 60 },
  sign: { w: 40, align: "left" },
};
const printOf = (k) => ({
    on: false,
    img: "",
    ...PD[k],
    ...(prefs.print?.[k] || {}),
  }),
  JM = { right: "flex-end", center: "center", left: "flex-start" };
const PAGED = {
  A4: [297, 210, 210, 297],
  A3: [420, 297, 297, 420],
  Letter: [279.4, 215.9, 215.9, 279.4],
};
const pageCfg = () => ({
  size: "A4",
  orient: "landscape",
  title: "تقرير العددي",
  watermark: "",
  wmOpacity: 0.12,
  ...(prefs.page || {}),
});
const pageDims = (c) => {
  const d = PAGED[c.size] || PAGED.A4;
  return c.orient === "portrait" ? { w: d[2], h: d[3] } : { w: d[0], h: d[1] };
};
const wmHTML = (t) =>
  t && t.trim()
    ? `<div class="pwm" aria-hidden="true">${esc(t.trim())}</div>`
    : "";
const uiPref = () => ({
  font: "md",
  density: "normal",
  showDuty: true,
  ...(prefs.ui || {}),
});
function applyUI() {
  const u = uiPref();
  document.body.dataset.font = u.font;
  document.body.dataset.density = u.density;
}
const edActive = () =>
  prefs.editor && typeof prefs.editor === "object" ? edNormalize(prefs.editor) : null;
const effPrint = (k) => {
  const ed = edActive();
  return ed ? { ...printOf(k), on: ed.images[k].on, img: ed.images[k].img, w: ed.images[k].w } : printOf(k);
};
const pimg = (k) => {
  const e = effPrint(k);
  return e.on && e.img
    ? `<img src="${e.img}" alt="" style="width:${e.w}mm">`
    : "";
};
function headHTML() {
  const l = pimg("logo"),
    h = pimg("head");
  if (!l && !h) return "";
  const a = effPrint("logo").align,
    z = (x) => (a === x ? l : "");
  return `<div class="phg"><div class="pl">${z("left")}</div><div class="pc">${z("center")}</div><div class="pr">${h}${z("right")}</div></div>`;
}
function footHTML() {
  const g = pimg("sign");
  return g
    ? `<div class="pimgs" style="justify-content:${JM[effPrint("sign").align]}">${g}</div>`
    : "";
}
function fitPrint() {
  if (document.body.classList.contains("ed-printing")) return 1;
  let z = 1;
  if (view === "dash") {
    const ed = edActive(),
      c = ed ? { size: ed.page.size, orient: ed.page.orient } : pageCfg(),
      avail =
        {
          A4: { landscape: 180, portrait: 255 },
          A3: { landscape: 263, portrait: 375 },
          Letter: { landscape: 186, portrait: 259 },
        }[c.size]?.[c.orient] || 180,
      mm = (i) =>
        (parseFloat(i.style.width) || 0) *
        (i.naturalWidth ? i.naturalHeight / i.naturalWidth : 0.5),
      stack = (c) =>
        [...c.querySelectorAll("img")].reduce((a, i) => a + mm(i) + 1, 0),
      head =
        $$("#phead .phg>div").reduce((a, c) => Math.max(a, stack(c)), 0) + 2,
      foot =
        $$("#pfoot img").reduce((a, i) => Math.max(a, mm(i)), 0) +
        ($("#pfoot img") ? 3 : 0),
      rows = $$("main > table:not(.duty) tr").length,
      total = head + rows * 5.3 + 3 + 3 * 7.2 + 6 + foot;
    z = Math.min(1, Math.max(0.5, avail / total));
  }
  document.documentElement.style.setProperty("--pz", z.toFixed(3));
  return z;
}
const doPrint = () => {
  fitPrint();
  print();
};
window.addEventListener("beforeprint", fitPrint);
function applyPrint() {
  const ed = edActive(),
    c = pageCfg(),
    pg = ed ? ed.page : c,
    dim = ed ? edDims(ed.page) : pageDims(c),
    s = $("#pgstyle");
  if (s)
    s.textContent = ed
      ? `@page{size:${dim.w}mm ${dim.h}mm;margin:${pg.margins.top}mm ${pg.margins.right}mm ${pg.margins.bottom}mm ${pg.margins.left}mm}`
      : `@page{size:${c.size} ${c.orient};margin:12mm}`;
  const wmo = ed ? ed.watermark.opacity : c.wmOpacity,
    wm = ed ? (ed.watermark.on ? String(ed.watermark.text || "").trim() : "") : c.watermark.trim();
  document.documentElement.style.setProperty("--wmo", String(wmo));
  const pw = $("#pwm");
  if (pw) {
    pw.hidden = !wm;
    pw.textContent = wm;
    pw.style.fontSize = ed ? `${ed.watermark.size}pt` : "";
    pw.style.color = ed ? ed.watermark.color || "#000000" : "";
  }
  $("#phead").innerHTML = headHTML();
  $("#pfoot").innerHTML = footHTML();
}
function readImg(f) {
  return new Promise((ok, no) => {
    if (!/^image\/(png|jpeg)$/.test(f.type))
      return no("الملف غير مدعوم: استخدم صورة PNG أو JPG");
    if (f.size > 8e6) return no("الصورة كبيرة جدًا (الحد 8 ميجابايت)");
    const r = new FileReader();
    r.onload = () => {
      const i = new Image();
      i.onload = () => {
        const k = Math.min(1, 900 / Math.max(i.width, i.height)),
          c = document.createElement("canvas");
        c.width = Math.round(i.width * k);
        c.height = Math.round(i.height * k);
        c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
        ok(c.toDataURL(f.type));
      };
      i.onerror = () => no("تعذر قراءة الصورة");
      i.src = r.result;
    };
    r.onerror = () => no("تعذر قراءة الملف");
    r.readAsDataURL(f);
  });
}
async function setPrint(k, patch) {
  prefs.print = { ...(prefs.print || {}), [k]: { ...printOf(k), ...patch } };
  const ei = prefs.editor?.images?.[k];
  if (ei) {
    const e = printOf(k);
    ei.on = !!(e.on && e.img);
    ei.img = e.img || "";
    if (patch.w) ei.w = edClamp(+patch.w, 5, 150);
    delete ei.removed;
  }
  await savePrefs();
  render();
}
function printUI() {
  const A3 = [
      ["right", "يمين"],
      ["center", "وسط"],
      ["left", "يسار"],
    ],
    pg = pageCfg();
  const img = (k, title, lab) => {
    const e = printOf(k);
    return `<fieldset class="pset" data-pk="${k}"><legend>${title}</legend>
<label class="inl"><input type="checkbox" data-pf="on" ${e.on ? "checked" : ""}> تفعيل</label>
<div class="row"><input type="file" accept="image/png,image/jpeg" data-pf="file"><button type="button" data-a="pdel" ${e.img ? "" : "disabled"}>حذف الصورة</button></div>
${e.img ? `<img class="pimg" src="${e.img}" alt="${title}">` : "<small>لم تُرفع صورة بعد</small>"}
<div class="row"><label>العرض (مم)<input type="number" min="5" max="150" data-pf="w" value="${e.w}"></label>${lab ? `<label>${lab}<select data-pf="align">${A3.map(([v, t]) => `<option value="${v}" ${v === e.align ? "selected" : ""}>${t}</option>`).join("")}</select></label>` : ""}</div></fieldset>`;
  };
  return `<div class="page"><fieldset class="pset"><legend>إعدادات صفحة التقرير</legend>
<label>عنوان التقرير<input data-pp="title" value="${esc(pg.title)}"></label>
<div class="row"><label>حجم الورق<select data-pp="size">${["A4", "A3", "Letter"].map((s) => `<option value="${s}" ${s === pg.size ? "selected" : ""}>${s}</option>`).join("")}</select></label><label>اتجاه الصفحة<select data-pp="orient"><option value="landscape" ${pg.orient === "landscape" ? "selected" : ""}>أفقي</option><option value="portrait" ${pg.orient === "portrait" ? "selected" : ""}>رأسي</option></select></label></div>
<div class="row"><label>نص العلامة المائية (اتركه فارغًا لإلغائها)<input data-pp="watermark" value="${esc(pg.watermark)}"></label><label>شفافية العلامة<input type="number" min="0.05" max="0.4" step="0.01" data-pp="wmOpacity" value="${pg.wmOpacity}"></label></div>
<p class="hint">هذه الإعدادات تخص الطباعة والمعاينة فقط ولا تُعدّل بيانات الأفراد.</p></fieldset>
${img("logo", "الشعار (أعلى التقرير)", "المحاذاة")}${img("head", "الترويسة (صورة — أعلى التقرير على اليمين)", null)}${img("sign", "التوقيع (أسفل التقرير)", "موضع التوقيع")}<p><button type="button" class="p" data-a="pview">معاينة الطباعة</button></p></div>`;
}
function previewUI() {
  const c = pageCfg(),
    { w, h } = pageDims(c),
    u = uiPref();
  return `<h3>معاينة الطباعة (${c.size} ${c.orient === "landscape" ? "أفقي" : "رأسي"})</h3><div class="pvwrap" style="--wmo:${c.wmOpacity}"><div class="sheet" style="width:${w}mm;min-height:${h}mm">${wmHTML(c.watermark)}${headHTML()}${report()}${u.showDuty ? duty() : ""}${footHTML()}</div></div><p><button type="button" class="p" data-a="pvprint">طباعة / حفظ PDF</button> <button type="button" data-a="close">إغلاق</button></p>`;
}
const ED_FONTS = ["Segoe UI", "Tahoma", "Arial", "Times New Roman", "Courier New"];
const ED_IMG_LABELS = {
  logo: "الشعار (يتكرر أعلى الصفحات)",
  head: "الترويسة (صورة — أعلى الصفحات)",
  sign: "التوقيع (أسفل الصفحة الأخيرة)",
};
const ED_ALIGN = { right: "يمين", center: "وسط", left: "يسار" };
const ED_DENS = { normal: "عادي", compact: "مضغوط", wide: "واسع" };
const edClamp = (v, a, b) => Math.min(b, Math.max(a, v));
function edDims(pg) {
  return pageDims({ size: pg.size || "A4", orient: pg.orient || "landscape" });
}
function edBase() {
  const c = pageCfg(),
    l = printOf("logo"),
    h = printOf("head"),
    s = printOf("sign"),
    pg = { size: PAGED[c.size] ? c.size : "A4", orient: c.orient === "portrait" ? "portrait" : "landscape" },
    dim = pageDims(pg),
    margins = { top: 16, bottom: 16, left: 12, right: 12 },
    mk = (k, e, defW, align) => {
      const w = edClamp(+e.w || defW, 5, 150),
        ratio = +e.ratio > 0 ? +e.ratio : 0.5;
      let x, y;
      if (k === "logo") {
        x = align === "left" ? margins.left : align === "right" ? dim.w - margins.right - w : (dim.w - w) / 2;
        y = 4;
      } else if (k === "head") {
        x = dim.w - margins.right - w;
        y = 4;
      } else {
        x = align === "right" ? dim.w - margins.right - w : align === "center" ? (dim.w - w) / 2 : margins.left;
        y = Math.max(margins.top, dim.h - margins.bottom - w * ratio - 2);
      }
      return {
        on: !!(e.on && e.img),
        img: e.img || "",
        w,
        ratio,
        x: edClamp(x, 0, Math.max(0, dim.w - w)),
        y: edClamp(y, 0, Math.max(0, dim.h - w * ratio)),
        repeat: true,
      };
    },
    wmText = (c.watermark || "").trim();
  return {
    page: { size: pg.size, orient: pg.orient, margins, fontSize: 12, density: "normal", repeatHead: true },
    texts: {},
    images: {
      logo: mk("logo", l, 30, l.align || "center"),
      head: mk("head", h, 60, "right"),
      sign: mk("sign", s, 40, s.align || "left"),
    },
    watermark: {
      on: !!wmText,
      text: c.watermark || "",
      opacity: edClamp(+c.wmOpacity || 0.12, 0.02, 0.8),
      size: 48,
      color: "#000000",
      x: 0,
      y: 0,
    },
    title: c.title || "تقرير العددي",
  };
}
function edNormalize(raw) {
  const base = edBase();
  if (!raw || typeof raw !== "object") return base;
  const sp = raw.page && typeof raw.page === "object" ? raw.page : {},
    pg = { ...base.page, ...sp };
  pg.size = PAGED[pg.size] ? pg.size : "A4";
  pg.orient = pg.orient === "portrait" ? "portrait" : "landscape";
  pg.fontSize = edClamp(+pg.fontSize || 12, 6, 36);
  pg.density = ED_DENS[pg.density] ? pg.density : "normal";
  pg.repeatHead = pg.repeatHead !== false;
  const sm = sp.margins && typeof sp.margins === "object" ? sp.margins : {};
  pg.margins = {};
  ["top", "bottom", "left", "right"].forEach((k) => {
    pg.margins[k] = edClamp(sm[k] !== undefined && Number.isFinite(+sm[k]) ? +sm[k] : base.page.margins[k], 0, 60);
  });
  const img = (k) => {
    const b = base.images[k],
      s = raw.images && typeof raw.images === "object" && raw.images[k] ? raw.images[k] : {},
      o = { ...b, ...s };
    if (!o.img && !o.on && !s.removed && b.on && b.img) {
      o.on = true;
      o.img = b.img;
      o.ratio = +b.ratio > 0 ? b.ratio : 0.5;
    }
    o.on = !!o.on;
    o.img = typeof o.img === "string" ? o.img : "";
    o.w = edClamp(+o.w || b.w, 5, 150);
    o.ratio = +o.ratio > 0 ? +o.ratio : b.ratio || 0.5;
    o.x = Number.isFinite(+o.x) ? +o.x : b.x;
    o.y = Number.isFinite(+o.y) ? +o.y : b.y;
    o.repeat = o.repeat !== false;
    if (s.removed) o.removed = true;
    else delete o.removed;
    return o;
  };
  const wmS = raw.watermark && typeof raw.watermark === "object" ? raw.watermark : {},
    wm = { ...base.watermark, ...wmS };
  wm.on = wm.on !== undefined ? !!wm.on : base.watermark.on;
  wm.text = String(wm.text || "");
  wm.opacity = edClamp(Number.isFinite(+wm.opacity) ? +wm.opacity : 0.12, 0.02, 0.8);
  wm.size = edClamp(+wm.size || 48, 10, 200);
  wm.color = typeof wm.color === "string" && wm.color ? wm.color : "#000000";
  const wmDim = edDims(pg),
    wmMaxX = Math.max(10, wmDim.w / 2 - 10),
    wmMaxY = Math.max(10, wmDim.h / 2 - 10);
  wm.x = edClamp(Number.isFinite(+wm.x) ? +wm.x : 0, -wmMaxX, wmMaxX);
  wm.y = edClamp(Number.isFinite(+wm.y) ? +wm.y : 0, -wmMaxY, wmMaxY);
  const texts = {};
  if (raw.texts && typeof raw.texts === "object") {
    Object.entries(raw.texts).forEach(([k, v]) => {
      if (!v || typeof v !== "object") return;
      const o = { ...v };
      if (o.size !== undefined) o.size = edClamp(+o.size || 12, 6, 72);
      if (o.x !== undefined) o.x = Number.isFinite(+o.x) ? +o.x : 0;
      if (o.y !== undefined) o.y = Number.isFinite(+o.y) ? +o.y : 0;
      texts[k] = o;
    });
  }
  return {
    page: pg,
    texts,
    images: { logo: img("logo"), head: img("head"), sign: img("sign") },
    watermark: wm,
    title: typeof raw.title === "string" ? raw.title : base.title,
  };
}
function edClampImages(d) {
  const dim = edDims(d.page);
  ["logo", "head", "sign"].forEach((k) => {
    const im = d.images[k],
      ratio = +im.ratio || 0.5;
    im.w = edClamp(+im.w || 30, 5, Math.min(150, dim.w));
    im.x = edClamp(+im.x || 0, 0, Math.max(0, dim.w - im.w));
    im.y = edClamp(+im.y || 0, 0, Math.max(0, dim.h - im.w * ratio));
  });
}
function edDefaultStyle(d, kind) {
  const size = edClamp(+d.page.fontSize || 12, 6, 36),
    base = { size, font: "Segoe UI", color: "#17211d", bold: false, align: "center", x: 0, y: 0 };
  if (kind === "title") return { ...base, size: Math.max(20, size + 8), bold: true, align: "center" };
  if (kind === "th" || kind === "tf") return { ...base, bold: true };
  if (kind === "dl") return { ...base, size: 9, bold: true, align: "center" };
  if (kind === "dn") return { ...base, size: 9, bold: true, align: "center" };
  return base;
}
function edTxtSpan(d, id, def, kind, ed) {
  const o = d.texts[id] || {},
    base = edDefaultStyle(d, kind),
    st = { ...base, ...o },
    text = o.text !== undefined ? o.text : def,
    x = +st.x || 0,
    y = +st.y || 0,
    size = edClamp(+st.size || base.size, 6, 72),
    font = st.font || base.font,
    color = st.color || base.color,
    align = ED_ALIGN[st.align] ? st.align : "center",
    style = `font-size:${size}pt;font-family:${esc(font)},Tahoma,sans-serif;color:${esc(color)};font-weight:${st.bold ? 700 : 400};text-align:${align};transform:translate(${x}mm,${y}mm);`;
  return `<span class="pr-t${ed && edSelText === id ? " pr-sel" : ""}" data-et="${esc(id)}"${ed ? ' contenteditable="true" spellcheck="false"' : ""} style="${style}">${esc(text)}</span>`;
}
const ED_LOC = [["serial", "الرقم التسلسلي"], ["rank", "الرتبة / الدرجة"], ["name", "الاسم"], ["lastReturn", "آخر عودة"], ["status", "الحالة"]];
const edPeople = () => edDoc === "people";
const edPfx = () => "pv:" + edView + ":";
const edTitleId = () => (edPeople() ? edPfx() + "title" : "title");
const edTitleDef = (d = edDraft) =>
  edPeople() ? (edView === "loc" ? "الأماكن الخارجية" : CATS[edView] || "تقرير") : (d?.title ?? "تقرير");
const edPersonCell = (p, k, list) => {
  if (k === "serial") return String(list.indexOf(p) + 1);
  if (k === "status") return st(p.status).name;
  if (k === "from" || k === "to") return leave(p) ? fmt(p[k], true) : "—";
  if (k === "lastReturn") return fmt(p.lastReturn, true);
  if (k === "discharge") return fmt(p.discharge);
  if (k === "cat") return CATS[p.cat] || "";
  if (k.startsWith("cf:")) return p.cf?.[k.slice(3)] ?? "";
  return p[k] ?? "";
};
const edLocCell = (p, k, list) =>
  k === "serial" ? String(list.indexOf(p) + 1) : k === "status" ? st(p.status).name : k === "lastReturn" ? fmt(p.lastReturn, true) : (p[k] ?? "");
const edLocGroups = () =>
  statuses
    .filter((s) => s.type === "external")
    .map((s) => ({
      s,
      list: people
        .filter((p) => p.status === s.id)
        .sort((a, b) => "onsz".indexOf(a.cat) - "onsz".indexOf(b.cat) || a.order - b.order),
    }));
function edPeopleDetails(d) {
  const pfx = edPfx();
  if (edView === "loc") {
    const head = `<tr>${ED_LOC.map(([k, t]) => `<th>${edTxtSpan(d, pfx + "h:" + k, t, "th", true)}</th>`).join("")}</tr>`,
      rows = [];
    edLocGroups().forEach(({ s, list }) => {
      rows.push({
        k: "g:" + s.id,
        html: `<tr class="pr-grp"><td colspan="${ED_LOC.length}">${edTxtSpan(d, pfx + "g:" + s.id, s.name, "th", true)}</td></tr>`,
      });
      if (!list.length)
        rows.push({ k: "e:" + s.id, html: `<tr><td colspan="${ED_LOC.length}">لا يوجد أفراد في هذا المكان</td></tr>` });
      list.forEach((p) =>
        rows.push({
          k: p.id,
          html: `<tr>${ED_LOC.map(([k]) => `<td>${edTxtSpan(d, `${pfx}r:${p.id}:${k}`, String(edLocCell(p, k, list) ?? ""), "td", true)}</td>`).join("")}</tr>`,
        })
      );
    });
    return { head, rows, foot: "", duty: [] };
  }
  const ks = cols(edView),
    list = sorted(shown()),
    head = `<tr>${ks.map((k) => `<th>${edTxtSpan(d, pfx + "h:" + k, label(k, edView), "th", true)}</th>`).join("")}</tr>`,
    rows = list.map((p) => ({
      k: p.id,
      html: `<tr>${ks.map((k) => `<td>${edTxtSpan(d, `${pfx}r:${p.id}:${k}`, String(edPersonCell(p, k, list) ?? ""), "td", true)}</td>`).join("")}</tr>`,
    }));
  return { head, rows, foot: "", duty: [] };
}
function edPeopleCellSpec(id) {
  const pfx = edPfx();
  if (!edPeople() || !id || !id.startsWith(pfx)) return null;
  const rest = id.slice(pfx.length);
  if (rest.startsWith("g:")) {
    const s = statuses.find((x) => x.id === rest.slice(2));
    return s ? { id, def: s.name, kind: "th", label: `عنوان مكان: ${s.name}` } : null;
  }
  if (!rest.startsWith("r:")) return null;
  const i = rest.indexOf(":", 2);
  if (i < 0) return null;
  const pid = rest.slice(2, i),
    key = rest.slice(i + 1),
    p = people.find((x) => x.id === pid);
  if (!p) return null;
  if (edView === "loc") {
    const col = ED_LOC.find(([k]) => k === key),
      list = edLocGroups().find((g) => g.s.id === p.status)?.list || [];
    return col ? { id, def: String(edLocCell(p, key, list) ?? ""), kind: "td", label: `خلية: ${dname(p)} / ${col[1]}` } : null;
  }
  if (!cols(edView).includes(key)) return null;
  return { id, def: String(edPersonCell(p, key, sorted(shown())) ?? ""), kind: "td", label: `خلية: ${dname(p)} / ${label(key, edView)}` };
}
function edDetails(d) {
  if (edPeople()) return edPeopleDetails(d);
  const { list, sum } = reportRows(),
    head = `<tr><th>${edTxtSpan(d, "rh:0", "الحالة", "th", true)}</th>${RC.map((c, i) => `<th>${edTxtSpan(d, "rh:" + (i + 1), c[1], "th", true)}</th>`).join("")}</tr>`,
    rows = list.map(({ k, r, s }) => {
      const cls = k === "موجود" ? "present" : k === "_out" ? "diff" : "",
        cells = r
          .map(
            (v, j) =>
              `<td${j === 0 && s?.color ? ` style="border-inline-start:5px solid ${esc(s.color)}"` : ""}>${edTxtSpan(d, `rr:${k}:${j}`, String(v ?? ""), "td", true)}</td>`
          )
          .join("");
      return { k, cls, html: `<tr class="${cls}">${cells}</tr>` };
    }),
    foot = `<tr><td>${edTxtSpan(d, "rf:0", "مجموع القوة", "tf", true)}</td>${sum.map((v, j) => `<td>${edTxtSpan(d, "rf:" + (j + 1), String(v), "tf", true)}</td>`).join("")}</tr>`,
    dep = prefs.duty || [],
    dutyRows = uiPref().showDuty
      ? POSTS.map((post, i) => {
          const p = people.find((x) => x.id === dep[i]);
          return `<tr><td class="pr-dl">${edTxtSpan(d, "dl:" + i, post, "dl", true)}</td><td>${edTxtSpan(d, "dn:" + i, p ? dname(p, i) : "", "dn", true)}</td></tr>`;
        })
      : [];
  return { head, rows, foot, duty: dutyRows };
}
function edPageVars(d) {
  const dens = d.page.density,
    pad = dens === "compact" ? "0.8mm" : dens === "wide" ? "2.4mm" : "1.4mm",
    padx = dens === "compact" ? "0.9mm" : dens === "wide" ? "1.6mm" : "1.2mm",
    lh = dens === "compact" ? "1.2" : dens === "wide" ? "1.5" : "1.35";
  return `--prpad:${pad};--prpadx:${padx};--prlh:${lh};`;
}
function edMeasure(d, det) {
  const dim = edDims(d.page),
    m = d.page.margins,
    cw = Math.max(20, dim.w - m.left - m.right),
    wrap = document.createElement("div");
  wrap.className = "pr-measure";
  wrap.innerHTML = `<div class="pr-page" style="width:${dim.w}mm;height:${dim.h}mm;${edPageVars(d)}"><div class="pr-body" style="width:${cw}mm"><h1 class="pr-title">${edTxtSpan(d, edTitleId(), edTitleDef(d), "title", false)}</h1><table class="pr-table"><thead>${det.head}</thead><tbody>${det.rows.map((r) => r.html).join("")}</tbody><tfoot>${det.foot}</tfoot></table><table class="duty"><tbody>${det.duty.join("")}</tbody></table></div></div>`;
  document.body.appendChild(wrap);
  try {
    const body = wrap.querySelector(".pr-body"),
      bw = body.getBoundingClientRect().width || 1,
      mm = cw / bw,
      H = (el) => (el ? el.getBoundingClientRect().height * mm : 0);
    return {
      titleH: H(wrap.querySelector(".pr-title")) + 3,
      headH: H(wrap.querySelector(".pr-table:not(.pr-duty) thead tr")),
      rowHs: [...wrap.querySelectorAll(".pr-table:not(.pr-duty) tbody tr")].map(H),
      footH: H(wrap.querySelector(".pr-table:not(.pr-duty) tfoot tr")),
      dutyHs: [...wrap.querySelectorAll(".duty tbody tr")].map(H),
      contentH: Math.max(20, dim.h - m.top - m.bottom - 1),
    };
  } finally {
    wrap.remove();
  }
}
function edLayout(d, det) {
  const M = edMeasure(d, det),
    pages = [],
    start = () => {
      const p = { title: false, showHead: false, rows: [], foot: false, duty: [], used: 0 };
      pages.push(p);
      return p;
    },
    repeat = d.page.repeatHead !== false;
  let cur = start(),
    tableStarted = false;
  if (M.titleH) {
    cur.title = true;
    cur.used += M.titleH;
  }
  det.rows.forEach((row, i) => {
    const rh = M.rowHs[i] ?? 5;
    if (cur.rows.length > 0 && cur.used + rh > M.contentH) cur = start();
    if (cur.rows.length === 0) {
      const needHead = !tableStarted || repeat,
        cost = (needHead ? M.headH : 0) + rh;
      if (cur.used > 0 && cur.used + cost > M.contentH) cur = start();
    }
    const needHeadNow = cur.rows.length === 0 && (!tableStarted || repeat);
    if (cur.rows.length === 0) {
      if (needHeadNow) {
        cur.showHead = true;
        tableStarted = true;
        cur.used += M.headH;
      }
    }
    cur.rows.push(row);
    cur.used += rh;
  });
  if (M.footH > 0) {
    if (cur.used > 0 && cur.used + M.footH > M.contentH) {
      cur = start();
      if (repeat && tableStarted) {
        cur.showHead = true;
        cur.used += M.headH;
      }
    } else if (!cur.rows.length && cur.rows.length === 0 && (!tableStarted || repeat)) {
      cur.showHead = true;
      tableStarted = true;
      cur.used += M.headH;
    }
    cur.foot = true;
    cur.used += M.footH;
  }
  det.duty.forEach((rowHtml, i) => {
    const dh = M.dutyHs[i] ?? 6;
    let gap = cur.duty.length === 0 && (cur.title || cur.rows.length || cur.foot) ? 6 : 0;
    if (cur.used > 0 && cur.used + gap + dh > M.contentH) {
      cur = start();
      gap = 0;
    }
    cur.duty.push(rowHtml);
    cur.used += gap + dh;
  });
  return { pages, M, det };
}
function edPagesHTML(d) {
  const det = edDetails(d),
    L = edLayout(d, det),
    total = L.pages.length,
    dim = edDims(d.page),
    m = d.page.margins;
  return L.pages
    .map((p, idx) => {
      const wm = d.watermark,
        wmText = wm.on ? String(wm.text || "").trim() : "",
        wmo = Number.isFinite(+wm.opacity) ? +wm.opacity : 0.12,
        wmHTML = wmText
          ? `<div class="pwm pr-wm" data-ed-wm="1" style="top:50%;left:50%;transform:translate(calc(-50% + ${+wm.x || 0}mm), calc(-50% + ${+wm.y || 0}mm)) rotate(-30deg);font-size:${+wm.size || 48}pt;color:${esc(wm.color || "#000")};opacity:${wmo};">${esc(wmText)}</div>`
          : "";
      let imgs = "";
      ["logo", "head", "sign"].forEach((k) => {
        const im = d.images[k];
        if (!im.on || !im.img) return;
        if (k === "sign" ? idx !== total - 1 : idx > 0 && im.repeat === false) return;
        const imW = edClamp(+im.w || 30, 5, dim.w),
          ratio = +im.ratio || 0.5,
          x = edClamp(+im.x || 0, 0, Math.max(0, dim.w - imW)),
          y = edClamp(+im.y || 0, 0, Math.max(0, dim.h - imW * ratio));
        imgs += `<div class="pr-imgw${edSelImg === k ? " pr-sel" : ""}" data-ed-img="${k}" style="left:${x}mm;top:${y}mm;width:${imW}mm"><img src="${esc(im.img)}" alt="" draggable="false"><span class="ed-rs" data-ed-rs="${k}"></span></div>`;
      });
      const title = p.title ? `<h1 class="pr-title">${edTxtSpan(d, edTitleId(), edTitleDef(d), "title", true)}</h1>` : "",
        table =
          p.rows.length || p.foot
            ? `<table class="pr-table"><thead>${p.showHead ? det.head : ""}</thead>${p.rows.length ? `<tbody>${p.rows.map((r) => r.html).join("")}</tbody>` : ""}${p.foot ? `<tfoot>${det.foot}</tfoot>` : ""}</table>`
            : "",
        duty = p.duty.length
          ? `<table class="duty${p.title || p.rows.length || p.foot ? "" : " pr-top"}"><tbody>${p.duty.join("")}</tbody></table>`
          : "",
        guide = `<div class="pr-guide" style="top:${m.top}mm;left:${m.left}mm;right:${m.right}mm;bottom:${m.bottom}mm"></div>`;
      return `<div class="ed-page-wrap" style="width:calc(${dim.w}mm * var(--edzoom,.55));height:calc(${dim.h}mm * var(--edzoom,.55))"><section class="sheet pr-page ed-page" data-page="${idx}" style="width:${dim.w}mm;height:${dim.h}mm;min-height:${dim.h}mm;${edPageVars(d)}">${wmHTML}${guide}${imgs}<div class="pr-body" style="top:${m.top}mm;left:${m.left}mm;right:${m.right}mm;bottom:${m.bottom}mm">${title}${table}${duty}</div></section></div>`;
    })
    .join("");
}
function edSyncPrintFromPreview() {
  const ep = $("#eprint");
  if (!ep) return;
  const src = $("#edScroll .ed-pages");
  if (!src || !src.children.length) {
    ep.innerHTML = "";
    return;
  }
  ep.innerHTML = [...src.querySelectorAll(".pr-page")]
    .map((p) => {
      const c = p.cloneNode(true);
      c.classList.remove("ed-page", "pr-active");
      c.querySelectorAll(".pr-guide,.ed-rs").forEach((x) => x.remove());
      c.querySelectorAll(".pr-sel").forEach((x) => x.classList.remove("pr-sel"));
      c.querySelectorAll("[contenteditable]").forEach((x) => x.removeAttribute("contenteditable"));
      c.querySelectorAll("[spellcheck]").forEach((x) => x.removeAttribute("spellcheck"));
      return c.outerHTML;
    })
    .join("");
}
function edFitZoom() {
  const sc = $("#edScroll");
  if (!sc || !edDraft) return;
  const dim = edDims(edDraft.page),
    avail = Math.max(200, sc.clientWidth - 36),
    px = (dim.w * 96) / 25.4,
    z = edClamp(avail / px, 0.2, 1);
  sc.style.setProperty("--edzoom", z.toFixed(3));
}
function edUpdatePager() {
  const total = $$("#edScroll .pr-page").length;
  edPage = edClamp(edPage, 0, Math.max(0, total - 1));
  const info = $("#edPgInfo");
  if (info) info.textContent = `صفحة ${edPage + 1} من ${Math.max(1, total)}`;
  const prev = $("[data-a=edprev]"),
    next = $("[data-a=ednext]");
  if (prev) prev.disabled = edPage <= 0;
  if (next) next.disabled = edPage >= total - 1;
  $$("#edScroll .pr-page").forEach((p, i) => {
    p.classList.toggle("pr-active", i === edPage);
    const w = p.closest(".ed-page-wrap");
    if (w) w.classList.toggle("pr-active", i === edPage);
  });
}
function edClampTexts() {
  if (!edDraft) return;
  const dim = edDims(edDraft.page),
    done = new Set();
  $$("#edScroll .pr-page").forEach((p) => {
    const pr = p.getBoundingClientRect();
    if (!pr.width || !pr.height) return;
    const mm = dim.w / pr.width;
    p.querySelectorAll(".pr-t[data-et]").forEach((sp) => {
      const id = sp.dataset.et;
      if (done.has(id)) return;
      done.add(id);
      const o = edDraft.texts[id];
      if (!o || (!(+o.x || 0) && !(+o.y || 0))) return;
      const sr = sp.getBoundingClientRect();
      if (!sr.width || !sr.height) return;
      let dx = 0,
        dy = 0;
      if (sr.width <= pr.width - 1) {
        if (sr.left < pr.left) dx = (pr.left - sr.left) * mm;
        else if (sr.right > pr.right) dx = (pr.right - sr.right) * mm;
      }
      if (sr.height <= pr.height - 1) {
        if (sr.top < pr.top) dy = (pr.top - sr.top) * mm;
        else if (sr.bottom > pr.bottom) dy = (pr.bottom - sr.bottom) * mm;
      }
      if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
        o.x = Math.round(edClamp((+o.x || 0) + dx, -500, 500) * 10) / 10;
        o.y = Math.round(edClamp((+o.y || 0) + dy, -500, 500) * 10) / 10;
        $$("#edScroll .pr-t").forEach((el) => {
          if (el.dataset.et === id) el.style.transform = `translate(${o.x}mm,${o.y}mm)`;
        });
        if (id === edSelText) {
          ["x", "y"].forEach((k) => {
            const inp = $(`#edProps [data-etp=${k}]`);
            if (inp && inp !== document.activeElement) inp.value = o[k];
          });
        }
      }
    });
  });
}
function edRenderPages() {
  if (!edDraft || !$("#edScroll")) return;
  edClampImages(edDraft);
  const specs = edTextSpecs();
  if (!specs.some((x) => x.id === edSelText)) edSelText = edTitleId();
  if (!ED_IMG_LABELS[edSelImg]) edSelImg = "";
  const sc = $("#edScroll"),
    top = sc.scrollTop;
  sc.innerHTML = `<div class="ed-pages">${edPagesHTML(edDraft)}</div>`;
  sc.scrollTop = top;
  edClampTexts();
  edFitZoom();
  edSyncPrintFromPreview();
  edUpdatePager();
}
function edGoPage(step) {
  const pages = $$("#edScroll .pr-page");
  if (!pages.length) return;
  const n = edClamp(edPage + step, 0, pages.length - 1);
  if (n === edPage) return;
  edPage = n;
  edUpdatePager();
  if (pages[edPage]) pages[edPage].scrollIntoView({ block: "nearest", inline: "nearest" });
}
function edTextSpecs() {
  if (edPeople()) {
    const pfx = edPfx(),
      specs = [{ id: pfx + "title", def: edTitleDef(), kind: "title", label: "عنوان الصفحة" }];
    if (edView === "loc") {
      ED_LOC.forEach(([k, t]) => specs.push({ id: pfx + "h:" + k, def: t, kind: "th", label: `عنوان عمود: ${t}` }));
      statuses
        .filter((s) => s.type === "external")
        .forEach((s) => specs.push({ id: pfx + "g:" + s.id, def: s.name, kind: "th", label: `عنوان مكان: ${s.name}` }));
    } else
      cols(edView).forEach((k) => {
        const t = label(k, edView);
        specs.push({ id: pfx + "h:" + k, def: t, kind: "th", label: `عنوان عمود: ${t}` });
      });
    return specs;
  }
  const specs = [{ id: "title", def: edDraft.title, kind: "title", label: "عنوان التقرير" }],
    heads = ["الحالة", ...RC.map((c) => c[1])];
  heads.forEach((t, j) => specs.push({ id: "rh:" + j, def: t, kind: "th", label: `عنوان عمود: ${t}` }));
  const { list, sum } = reportRows();
  list.forEach(({ k, r }) =>
    r.forEach((v, j) =>
      specs.push({
        id: `rr:${k}:${j}`,
        def: String(v ?? ""),
        kind: "td",
        label: `خلية: ${r[0]} / ${j === 0 ? "الحالة" : RC[j - 1][1]}`,
      })
    )
  );
  ["مجموع القوة", ...sum.map(String)].forEach((t, j) => specs.push({ id: "rf:" + j, def: t, kind: "tf", label: `التذييل: ${t}` }));
  const dep = prefs.duty || [];
  if (uiPref().showDuty)
    POSTS.forEach((post, i) => {
      const p = people.find((x) => x.id === dep[i]);
      specs.push({ id: "dl:" + i, def: post, kind: "dl", label: `جدول الخدمة: ${post}` });
      specs.push({ id: "dn:" + i, def: p ? dname(p, i) : "", kind: "dn", label: `اسم: ${post}` });
    });
  return specs;
}
function edSelInfo() {
  const specs = edTextSpecs(),
    sp = specs.find((x) => x.id === edSelText) || edPeopleCellSpec(edSelText) || specs[0],
    base = edDefaultStyle(edDraft, sp.kind),
    o = edDraft.texts[sp.id] || {},
    st = { ...base, ...o };
  return {
    sp,
    st: {
      ...st,
      size: edClamp(+st.size || base.size, 6, 72),
      x: Number.isFinite(+st.x) ? +st.x : 0,
      y: Number.isFinite(+st.y) ? +st.y : 0,
      text: o.text !== undefined ? o.text : sp.def,
    },
  };
}
function edImgSection(k) {
  const im = edDraft.images[k],
    title = ED_IMG_LABELS[k];
  return `<fieldset class="pset ed-im"><legend>${title}</legend>
<label class="inl"><input type="checkbox" data-eimgp="on" data-ek="${k}" ${im.on ? "checked" : ""}> تفعيل الظهور</label>
${k === "sign" ? "" : `<label class="inl"><input type="checkbox" data-eimgp="repeat" data-ek="${k}" ${im.repeat !== false ? "checked" : ""}> تكرار ${k === "logo" ? "الشعار" : "الترويسة"} في الصفحات التالية</label>`}
<div class="row"><input type="file" accept="image/png,image/jpeg" data-efile="${k}"><button type="button" data-a="edimgdel" data-k="${k}" ${im.img ? "" : "disabled"}>حذف الصورة</button></div>
${im.img ? `<img class="pimg" src="${esc(im.img)}" alt="${title}">` : "<small>لم تُرفع صورة بعد</small>"}
<div class="ed-row"><label>العرض (مم)<input type="number" data-eimgp="w" data-ek="${k}" min="5" max="150" value="${im.w}"></label><label>الموضع X (مم)<input type="number" data-eimgp="x" data-ek="${k}" value="${im.x}"></label><label>الموضع Y (مم)<input type="number" data-eimgp="y" data-ek="${k}" value="${im.y}"></label></div>
<p><button type="button" data-a="edimgreset" data-k="${k}">إعادة الوضع الافتراضي</button></p></fieldset>`;
}
function edSideHTML() {
  const info = edSelInfo(),
    sp = info.sp,
    st = info.st,
    specs = edTextSpecs(),
    pg = edDraft.page,
    m = pg.margins,
    wm = edDraft.watermark,
    fonts = ED_FONTS.includes(st.font) ? ED_FONTS : [...ED_FONTS, st.font];
  const picks = specs.some((s) => s.id === sp.id) ? specs : [sp, ...specs];
  return `<div class="ed-sec" id="edProps"><h3>تنسيق النصوص</h3>
<label>النص المحدد<select data-edpick="1">${picks.map((s) => `<option value="${esc(s.id)}" ${s.id === sp.id ? "selected" : ""}>${esc(s.label)}</option>`).join("")}</select></label>
<label>محتوى النص<input data-etp="text" value="${esc(st.text)}"></label>
<div class="ed-row"><label>نوع الخط<select data-etp="font">${fonts.map((f) => `<option value="${esc(f)}" ${f === st.font ? "selected" : ""}>${esc(f)}</option>`).join("")}</select></label><label>حجم الخط (pt)<input type="number" data-etp="size" min="6" max="72" step="1" value="${st.size}"></label></div>
<div class="ed-row"><label>لون النص<input type="color" data-etp="color" value="${/^#[0-9a-f]{6}$/i.test(st.color) ? st.color : "#17211d"}"></label><label>المحاذاة<select data-etp="align">${["right", "center", "left"].map((a) => `<option value="${a}" ${a === st.align ? "selected" : ""}>${ED_ALIGN[a]}</option>`).join("")}</select></label><label class="inl"><input type="checkbox" data-etp="bold" ${st.bold ? "checked" : ""}> عريض</label></div>
<div class="ed-row"><label>إزاحة أفقية (مم)<input type="number" data-etp="x" step="1" value="${st.x}"></label><label>إزاحة رأسية (مم)<input type="number" data-etp="y" step="1" value="${st.y}"></label></div>
<div class="ed-row ed-move"><span>تحريك النص:</span><button type="button" data-a="edmove" data-dir="right" title="يمين">→</button><button type="button" data-a="edmove" data-dir="left" title="يسار">←</button><button type="button" data-a="edmove" data-dir="up" title="أعلى">↑</button><button type="button" data-a="edmove" data-dir="down" title="أسفل">↓</button><button type="button" data-a="edtextreset">استعادة هذا العنصر</button></div>
<p class="hint">يمكنك أيضًا الضغط على أي نص داخل المعاينة وتعديله مباشرة.</p></div>
<div class="ed-sec"><h3>إعدادات الصفحة</h3>
<div class="ed-row"><label>حجم الورق<select data-epp="size">${["A4", "A3", "Letter"].map((s) => `<option value="${s}" ${s === pg.size ? "selected" : ""}>${s}</option>`).join("")}</select></label><label>اتجاه الصفحة<select data-epp="orient"><option value="landscape" ${pg.orient === "landscape" ? "selected" : ""}>أفقي</option><option value="portrait" ${pg.orient === "portrait" ? "selected" : ""}>رأسي</option></select></label></div>
<div class="ed-row"><label>هامش أعلى (مم)<input type="number" data-epp="top" min="0" max="60" value="${m.top}"></label><label>هامش أسفل (مم)<input type="number" data-epp="bottom" min="0" max="60" value="${m.bottom}"></label></div>
<div class="ed-row"><label>هامش يمين (مم)<input type="number" data-epp="right" min="0" max="60" value="${m.right}"></label><label>هامش يسار (مم)<input type="number" data-epp="left" min="0" max="60" value="${m.left}"></label></div>
<div class="ed-row"><label>حجم المحتوى (pt)<input type="number" data-epp="fontSize" min="6" max="36" value="${pg.fontSize}"></label><label>تنسيق الجدول<select data-epp="density">${Object.keys(ED_DENS).map((x) => `<option value="${x}" ${x === pg.density ? "selected" : ""}>${ED_DENS[x]}</option>`).join("")}</select></label></div>
<label class="inl"><input type="checkbox" data-epp="repeatHead" ${pg.repeatHead !== false ? "checked" : ""}> تكرار عناوين الأعمدة في الصفحات التالية</label></div>
<div class="ed-sec"><h3>الصور والشعار</h3>${edImgSection("logo")}${edImgSection("head")}${edImgSection("sign")}</div>
<div class="ed-sec"><h3>العلامة المائية</h3>
<label class="inl"><input type="checkbox" data-ewm="on" ${wm.on ? "checked" : ""}> تفعيل العلامة المائية</label>
<label>نص العلامة المائية<input data-ewm="text" value="${esc(wm.text)}"></label>
<div class="ed-row"><label>الشفافية<input type="number" data-ewm="opacity" min="0.02" max="0.8" step="0.01" value="${wm.opacity}"></label><label>حجم الخط (pt)<input type="number" data-ewm="size" min="10" max="200" value="${wm.size}"></label><label>اللون<input type="color" data-ewm="color" value="${/^#[0-9a-f]{6}$/i.test(wm.color) ? wm.color : "#000000"}"></label></div>
<div class="ed-row"><label>إزاحة أفقية (مم)<input type="number" data-ewm="x" step="1" value="${wm.x}"></label><label>إزاحة رأسية (مم)<input type="number" data-ewm="y" step="1" value="${wm.y}"></label><button type="button" data-a="edwmreset">توسيط</button></div>
<p class="hint">اسحب العلامة المائية داخل المعاينة لتغيير موضعها.</p></div>`;
}
function edRefreshSide() {
  const side = $("#edSide");
  if (!side || !edDraft) return;
  const wrapSide = side.closest(".ed-side"),
    top = wrapSide?.scrollTop || 0;
  side.innerHTML = edSideHTML();
  if (wrapSide) wrapSide.scrollTop = top;
}
function edSyncImgInputs() {
  if (!edDraft) return;
  ["logo", "head", "sign"].forEach((k) => {
    const im = edDraft.images[k];
    ["w", "x", "y"].forEach((p) => {
      $$(`#edSide [data-eimgp="${p}"][data-ek="${k}"]`).forEach((i) => {
        if (i !== document.activeElement) i.value = im[p];
      });
    });
  });
}
function edShellHTML() {
  return `<div class="ed-wrap"><div class="ed-top"><h2>محرر الطباعة ومعاينة PDF</h2><div class="ed-actions"><button type="button" class="p" data-a="edsave">حفظ التصميم</button><button type="button" data-a="edreset">استعادة التصميم الأصلي</button><button type="button" data-a="edpdf">تصدير PDF</button><button type="button" data-a="pvprint">طباعة</button><button type="button" data-a="close">إغلاق</button></div></div>
<div class="ed-main"><aside class="ed-side"><div id="edSide">${edSideHTML()}</div></aside><div class="ed-stage"><div class="bar ed-nav"><button type="button" data-a="edprev">◀ السابق</button><span id="edPgInfo">صفحة 1 من 1</span><button type="button" data-a="ednext">التالي ▶</button><span class="hint">اضغط على أي نص لتعديله، واسحب الصور أو العلامة المائية لتغيير موضعها. الإطار المتقطع يوضح حدود منطقة الطباعة.</span></div><div id="edScroll" class="ed-scroll"></div></div></div><div id="edStatus" class="ed-status" role="status"></div></div>`;
}
function edStatusMsg(msg) {
  const s = $("#edStatus");
  if (s) s.textContent = msg || "";
}
function edCommitActiveText() {
  const ae = document.activeElement;
  if (!ae || !ae.matches?.("#edScroll [data-et]") || !edDraft) return;
  const id = ae.dataset.et,
    o = (edDraft.texts[id] = { ...(edDraft.texts[id] || {}) });
  o.text = (ae.innerText || ae.textContent || "").replace(/\u00a0/g, " ");
}
async function edSave() {
  if (!edDraft) return;
  edCommitActiveText();
  edRenderPages();
  prefs.editor = JSON.parse(JSON.stringify(edDraft));
  await savePrefs();
  edStatusMsg("تم حفظ التصميم");
  edSavedMark();
}
function edSavedMark() {
  const b = $('#f [data-a="edsave"]');
  if (!b) return;
  b.querySelectorAll(".ed-chk").forEach((x) => x.remove());
  const m = document.createElement("span");
  m.className = "ed-chk";
  m.setAttribute("aria-hidden", "true");
  m.textContent = "✓";
  b.appendChild(m);
  setTimeout(() => m.remove(), 1700);
}
async function edReset() {
  if (!edDraft) return;
  delete prefs.editor;
  await savePrefs();
  edDraft = edBase();
  edSelText = edTitleId();
  edSelImg = "";
  edPage = 0;
  edDrag = null;
  if ($("#f .ed-wrap")) {
    $("#edSide").innerHTML = edSideHTML();
    edRenderPages();
    edStatusMsg("تمت استعادة التصميم الأصلي");
  }
}
function edPrint(pdf) {
  if (!edDraft) return;
  edCommitActiveText();
  edRenderPages();
  const dim = edDims(edDraft.page),
    prevPageStyle = $("#pgstyle")?.textContent || "",
    prevTitle = document.title,
    tId = edTitleId(),
    info = edSelInfo(),
    outTitle = String(info.sp.id === tId ? info.st.text : (edDraft.texts[tId]?.text ?? edTitleDef() ?? "تقرير"))
      .replace(/[\\/:*?"<>|]/g, "")
      .trim();
  document.body.classList.add("ed-printing");
  const st = $("#pgstyle");
  if (st) st.textContent = `@page{size:${dim.w}mm ${dim.h}mm;margin:0}`;
  if (pdf) document.title = (outTitle || "تقرير") + ".pdf";
  edStatusMsg(pdf ? "اختر «حفظ كملف PDF» من نافذة الطباعة" : "جارٍ الطباعة...");
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    document.body.classList.remove("ed-printing");
    const s = $("#pgstyle");
    if (s) {
      const c = pageCfg();
      s.textContent = prevPageStyle || `@page{size:${c.size} ${c.orient};margin:12mm}`;
    }
    document.title = prevTitle;
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(cleanup, 1500);
  print();
}
function openEditor(doc) {
  edDoc = doc === "people" ? "people" : "dash";
  edView = view;
  edDraft = edNormalize(prefs.editor);
  edSelText = edTitleId();
  edSelImg = "";
  edPage = 0;
  edDrag = null;
  curMode = "editor";
  formDirty = false;
  $("#f").innerHTML = edShellHTML();
  const dlg = $("dialog");
  dlg.className = "ed";
  if (!dlg.open) dlg.showModal();
  edRenderPages();
  edStatusMsg(prefs.editor ? "تم تحميل آخر تصميم محفوظ" : "التصميم الأصلي");
}
function edControl(t) {
  if (!edDraft || !t || !t.closest?.("#f .ed-wrap")) return false;
  if (t.matches?.("#edScroll [data-et]") && t.isContentEditable) {
    const id = t.dataset.et,
      o = (edDraft.texts[id] = { ...(edDraft.texts[id] || {}) });
    o.text = (t.innerText || t.textContent || "").replace(/\u00a0/g, " ");
    const inp = $("#edProps [data-etp=text]");
    if (inp && edSelText === id && inp !== document.activeElement) inp.value = o.text;
    edSyncPrintFromPreview();
    return true;
  }
  if (t.dataset.edpick !== undefined) {
    if (t.value && t.value !== edSelText) edSelectText(t.value);
    return true;
  }
  if (t.dataset.etp !== undefined) {
    edUpdateTextProp(t.dataset.etp, t.type === "checkbox" ? t.checked : t.value);
    return true;
  }
  if (t.dataset.epp !== undefined) {
    edUpdatePage(t.dataset.epp, t.type === "checkbox" ? t.checked : t.value);
    return true;
  }
  if (t.dataset.eimgp !== undefined) {
    edUpdateImg(t.dataset.ek, t.dataset.eimgp, t.type === "checkbox" ? t.checked : t.value);
    return true;
  }
  if (t.dataset.efile !== undefined) {
    if (t.files && t.files[0]) edUploadImage(t.dataset.efile, t.files[0]);
    return true;
  }
  if (t.dataset.ewm !== undefined) {
    edUpdateWm(t.dataset.ewm, t.type === "checkbox" ? t.checked : t.value);
    return true;
  }
  return false;
}
function edSelectText(id) {
  if (!edDraft || !id || edSelText === id) return;
  edSelText = id;
  edSelImg = "";
  $$("#edScroll .pr-t").forEach((x) => x.classList.toggle("pr-sel", x.dataset.et === id));
  $$("#edScroll .pr-imgw").forEach((x) => x.classList.remove("pr-sel"));
  edRefreshSide();
}
function edUpdateTextProp(prop, val) {
  if (!edDraft) return;
  const info = edSelInfo(),
    o = (edDraft.texts[info.sp.id] = { ...(edDraft.texts[info.sp.id] || {}) });
  if (prop === "text") o.text = String(val ?? "");
  else if (prop === "font") o.font = val || "Segoe UI";
  else if (prop === "color") o.color = val || "#17211d";
  else if (prop === "bold") o.bold = !!val;
  else if (prop === "align") o.align = ED_ALIGN[val] ? val : "center";
  else if (prop === "size") o.size = edClamp(+val || 12, 6, 72);
  else if (prop === "x") o.x = edClamp(Number.isFinite(+val) ? +val : 0, -200, 200);
  else if (prop === "y") o.y = edClamp(Number.isFinite(+val) ? +val : 0, -200, 200);
  edRenderPages();
}
function edMoveText(dir) {
  if (!edDraft) return;
  const info = edSelInfo(),
    o = (edDraft.texts[info.sp.id] = { ...(edDraft.texts[info.sp.id] || {}) }),
    step = 2,
    x0 = Number.isFinite(+o.x) ? +o.x : 0,
    y0 = Number.isFinite(+o.y) ? +o.y : 0;
  if (dir === "right") o.x = edClamp(x0 + step, -200, 200);
  else if (dir === "left") o.x = edClamp(x0 - step, -200, 200);
  else if (dir === "down") o.y = edClamp(y0 + step, -200, 200);
  else if (dir === "up") o.y = edClamp(y0 - step, -200, 200);
  edRenderPages();
  const xi = $("#edProps [data-etp=x]"),
    yi = $("#edProps [data-etp=y]");
  if (xi) xi.value = o.x ?? x0;
  if (yi) yi.value = o.y ?? y0;
}
function edUpdatePage(k, val) {
  if (!edDraft) return;
  const pg = edDraft.page;
  if (["top", "bottom", "left", "right"].includes(k)) pg.margins[k] = edClamp(Number.isFinite(+val) ? +val : 12, 0, 60);
  else if (k === "size") {
    if (PAGED[val]) pg.size = val;
  } else if (k === "orient") pg.orient = val === "portrait" ? "portrait" : "landscape";
  else if (k === "fontSize") pg.fontSize = edClamp(+val || 12, 6, 36);
  else if (k === "density") pg.density = ED_DENS[val] ? val : "normal";
  else if (k === "repeatHead") pg.repeatHead = !!val;
  edClampImages(edDraft);
  edRenderPages();
  edSyncImgInputs();
}
function edUpdateImg(k, prop, val) {
  const im = edDraft?.images?.[k];
  if (!im) return;
  if (prop === "on") im.on = !!val;
  else if (prop === "w") im.w = edClamp(+val || im.w || 30, 5, 150);
  else if (prop === "x") im.x = Number.isFinite(+val) ? +val : 0;
  else if (prop === "y") im.y = Number.isFinite(+val) ? +val : 0;
  else if (prop === "repeat") im.repeat = !!val;
  edClampImages(edDraft);
  edRenderPages();
  edSyncImgInputs();
}
function edUpdateWm(k, val) {
  const wm = edDraft?.watermark;
  if (!wm) return;
  if (k === "on") wm.on = !!val;
  else if (k === "text") {
    wm.text = String(val ?? "");
    if (wm.text.trim() && !wm.on) {
      wm.on = true;
      const cb = $("#edSide [data-ewm=on]");
      if (cb) cb.checked = true;
    }
  } else if (k === "opacity") wm.opacity = edClamp(Number.isFinite(+val) ? +val : 0.12, 0.02, 0.8);
  else if (k === "size") wm.size = edClamp(+val || 48, 10, 200);
  else if (k === "color") wm.color = val || "#000000";
  else if (k === "x" || k === "y") {
    const dim = edDims(edDraft.page),
      mx = Math.max(10, dim.w / 2 - 10),
      my = Math.max(10, dim.h / 2 - 10);
    if (k === "x") wm.x = edClamp(Number.isFinite(+val) ? +val : 0, -mx, mx);
    else wm.y = edClamp(Number.isFinite(+val) ? +val : 0, -my, my);
  }
  edRenderPages();
  ["x", "y"].forEach((p) => {
    const inp = $(`#edSide [data-ewm=${p}]`);
    if (inp && inp !== document.activeElement) inp.value = wm[p];
  });
}
function edImgDel(k) {
  const im = edDraft?.images?.[k];
  if (!im) return;
  im.img = "";
  im.on = false;
  im.ratio = 0.5;
  im.removed = true;
  edRenderPages();
  edRefreshSide();
  edStatusMsg("تم حذف الصورة");
}
function edImgReset(k) {
  const im = edDraft?.images?.[k];
  if (!im) return;
  const base = edBase(),
    b = base.images[k];
  im.x = b.x;
  im.y = b.y;
  edClampImages(edDraft);
  edRenderPages();
  edRefreshSide();
}
function edWmReset() {
  if (!edDraft?.watermark) return;
  edDraft.watermark.x = 0;
  edDraft.watermark.y = 0;
  edRenderPages();
  edRefreshSide();
}
function edImageRatio(src) {
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res(i.naturalWidth ? i.naturalHeight / i.naturalWidth : 0.5);
    i.onerror = () => res(0.5);
    i.src = src;
  });
}
async function edUploadImage(k, file) {
  if (!file || !edDraft) return;
  try {
    const url = await readImg(file),
      ratio = await edImageRatio(url),
      im = edDraft.images[k],
      pg = edDims(edDraft.page);
    im.img = url;
    im.on = true;
    im.ratio = ratio;
    delete im.removed;
    im.w = edClamp(+im.w || 30, 5, Math.min(150, pg.w));
    im.x = edClamp(+im.x || 0, 0, Math.max(0, pg.w - im.w));
    im.y = edClamp(+im.y || 0, 0, Math.max(0, pg.h - im.w * ratio));
    edRenderPages();
    edRefreshSide();
    edStatusMsg("تم تحميل الصورة");
  } catch (e) {
    alert(e && e.message ? e.message : String(e));
  } finally {
    $$(`#edSide [data-efile="${k}"]`).forEach((inp) => (inp.value = ""));
  }
}
const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const STORES = ["personnel", "statuses", "history", "meta"],
  KIND = {
    auto: "تلقائية يومية",
    manual: "محلية يدوية",
    "pre-restore": "نسخة أمان قبل استعادة",
  };
async function snapshot() {
  const d = {};
  for (const n of STORES) d[n] = await rawAll(n);
  return d;
}
async function pruneBackups() {
  const l = (await rawAll("backups")).sort((a, b) => b.time - a.time).slice(30);
  if (!l.length) return;
  await new Promise((ok) => {
    const tx = db.transaction(["backups", "bkdata"], "readwrite");
    l.forEach((b) => {
      tx.objectStore("backups").delete(b.id);
      tx.objectStore("bkdata").delete(b.id);
    });
    tx.oncomplete = ok;
  });
}
async function createBackup(kind) {
  const data = await snapshot(),
    t = Date.now();
  const id = await new Promise((ok, no) => {
    const tx = db.transaction(["backups", "bkdata"], "readwrite"),
      r = tx
        .objectStore("backups")
        .add({
          time: t,
          day: ymd(new Date(t)),
          kind,
          counts: {
            personnel: data.personnel.length,
            statuses: data.statuses.length,
            history: data.history.length,
          },
        });
    r.onsuccess = () => tx.objectStore("bkdata").put({ id: r.result, data });
    tx.oncomplete = () => ok(r.result);
    tx.onerror = () => no(tx.error);
  });
  await pruneBackups();
  bklist = (await rawAll("backups")).sort((a, b) => b.time - a.time);
  return id;
}
async function autoBackup() {
  if (!db) return;
  const today = ymd(new Date());
  if (
    (await rawAll("backups")).some((b) => b.kind === "auto" && b.day === today)
  )
    return;
  await createBackup("auto");
  await sysLog("نسخة احتياطية", "نسخة تلقائية يومية");
  hist = await all("history");
}
function validateBackup(o) {
  const E = (m) => ({ ok: false, err: m });
  if (!o || typeof o !== "object" || o.app !== "strength-personnel")
    return E("الملف ليس نسخة احتياطية لهذا البرنامج");
  if (o.version !== 1) return E("إصدار النسخة غير مدعوم");
  const x = o.stores;
  if (!x || !STORES.every((k) => Array.isArray(x[k])))
    return E("بنية الملف غير مكتملة");
  const ids = new Set(),
    sid = new Set();
  for (const p of x.personnel) {
    if (!p || typeof p.id !== "string" || !["s", "n", "o"].includes(p.cat))
      return E("يوجد سجل فرد غير صالح");
    if (ids.has(p.id)) return E("يوجد أفراد بمعرّفات مكررة");
    ids.add(p.id);
  }
  for (const t of x.statuses) {
    if (
      !t ||
      typeof t.id !== "string" ||
      typeof t.name !== "string" ||
      !["other", "leave", "external"].includes(t.type)
    )
      return E("توجد حالة غير صالحة");
    sid.add(t.id);
  }
  if (!sid.has("موجود")) return E("الحالة الأساسية «موجود» مفقودة");
  if (x.personnel.some((p) => p.status && !sid.has(p.status)))
    return E("يوجد فرد مرتبط بحالة غير موجودة");
  if (x.meta.some((m) => !m || typeof m.id !== "string"))
    return E("بيانات الإعدادات غير صالحة");
  if (x.history.some((h) => !h || typeof h.type !== "string"))
    return E("سجل التحركات غير صالح");
  return {
    ok: true,
    sum: {
      created: o.created,
      personnel: x.personnel.length,
      statuses: x.statuses.length,
      history: x.history.length,
    },
  };
}
async function restoreData(x, label) {
  if (bkBusy) return;
  bkBusy = true;
  try {
    await createBackup("pre-restore");
    await new Promise((ok, no) => {
      const tx = db.transaction(STORES, "readwrite");
      for (const n of STORES) {
        const o = tx.objectStore(n);
        o.clear();
        x[n].forEach((r) => o.put(r));
      }
      tx.oncomplete = ok;
      tx.onerror = tx.onabort = () => no(tx.error);
    });
    await write((_, __, h) =>
      h.add({
        type: "استعادة نسخة احتياطية",
        who: label,
        old: "",
        val: `${x.personnel.length} فرد`,
        time: Date.now(),
      }),
    );
    sort = null;
    sel.clear();
    await refresh();
  } catch (e) {
    alert("تعذّرت الاستعادة: " + (e?.message || e));
  } finally {
    bkBusy = false;
  }
}
async function importObj(o, label) {
  if (bkBusy) return alert("عملية أخرى قيد التنفيذ، انتظر قليلًا");
  const v = validateBackup(o);
  if (!v.ok) return alert("تعذّر استيراد الملف: " + v.err);
  if (
    !confirm(
      `⚠️ ستُستبدل كل البيانات الحالية ببيانات النسخة (${v.sum.personnel} فرد، ${v.sum.statuses} حالة، ${v.sum.history} سجل${v.sum.created ? "، بتاريخ " + new Date(v.sum.created).toLocaleString("ar-EG") : ""}). سيُنشأ قبلها نسخة أمان تلقائيًا. متابعة؟`,
    )
  )
    return;
  await restoreData(o.stores, label);
  alert("تمت الاستعادة بنجاح");
}
async function restoreId(id) {
  const rec = await new Promise((ok) => {
    const r = db.transaction("bkdata").objectStore("bkdata").get(id);
    r.onsuccess = () => ok(r.result);
  });
  if (!rec) return alert("النسخة غير موجودة");
  await importObj(
    {
      app: "strength-personnel",
      version: 1,
      created:
        bklist.find((b) => b.id === id)?.time &&
        new Date(bklist.find((b) => b.id === id).time).toISOString(),
      stores: rec.data,
    },
    "نسخة محلية",
  );
}
function dl(name, text) {
  if (!URL.createObjectURL) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
}
const stamp = (t) =>
  ymd(new Date(t)) +
  "-" +
  String(new Date(t).getHours()).padStart(2, "0") +
  String(new Date(t).getMinutes()).padStart(2, "0");
async function saveJSON(name, text) {
  if (window.showSaveFilePicker) {
    try {
      const h = await showSaveFilePicker({
          suggestedName: name,
          types: [
            {
              description: "نسخة احتياطية JSON",
              accept: { "application/json": [".json"] },
            },
          ],
        }),
        w = await h.createWritable();
      await w.write(text);
      await w.close();
      return { name: h.name || name };
    } catch (e) {
      if (e && e.name === "AbortError") return false;
    }
  }
  const n = prompt(
    "اكتب اسم ملف النسخة الاحتياطية (سيُحفظ في مكان التنزيلات الذي حدده المتصفح):",
    name,
  );
  if (n === null) return false;
  const f = (n.trim() || name).replace(/[\\/:*?"<>|]/g, "-"),
    fn = /\.json$/i.test(f) ? f : f + ".json";
  dl(fn, text);
  return { name: fn };
}
async function exportFile() {
  const t = Date.now(),
    o = {
      app: "strength-personnel",
      version: 1,
      created: new Date(t).toISOString(),
      stores: await snapshot(),
    };
  const saved = await saveJSON(
    `strength-backup-${stamp(t)}.json`,
    JSON.stringify(o),
  );
  if (!saved) return null;
  await write((_, __, h, m) => {
    m.put({ id: "bkinfo", lastExport: t });
    h.add({
      type: "تصدير نسخة احتياطية",
      who: "النظام",
      old: "",
      val: `${o.stores.personnel.length} فرد`,
      time: t,
    });
  });
  await refresh();
  return { name: saved.name, count: o.stores.personnel.length };
}
async function doExport() {
  if (bkBusy) return alert("عملية أخرى قيد التنفيذ، انتظر قليلًا");
  bkBusy = true;
  try {
    const r = await exportFile();
    if (r)
      alert(
        `تم تصدير النسخة الاحتياطية بنجاح.\nاسم الملف: ${r.name}\nعدد الأفراد: ${r.count}`,
      );
  } catch (e) {
    alert("تعذّر التصدير: " + (e?.message || e));
  } finally {
    bkBusy = false;
  }
}
function importFile(f) {
  const r = new FileReader();
  r.onload = () => {
    let o;
    try {
      o = JSON.parse(r.result);
    } catch {
      return alert("تعذّر استيراد الملف: الملف ليس JSON صالحًا");
    }
    importObj(o, f.name);
  };
  r.onerror = () => alert("تعذّرت قراءة الملف");
  r.readAsText(f);
}
const backupBanner = () => {
  const l = bkinfo.lastExport,
    d = l ? Math.floor((Date.now() - l) / 864e5) : 0;
  return l && d < 7
    ? ""
    : `<div class="warn" role="alert">${l ? `مرّ ${d} أيام على آخر نسخة احتياطية مُصدَّرة.` : "لم تُصدَّر أي نسخة احتياطية بعد."} النسخ التلقائية محفوظة داخل متصفح هذا الجهاز فقط، ولا تحمي من مسح بيانات المتصفح أو فورمات الجهاز — صدّر نسخة إلى فلاشة. <button class="p" data-a="bkexport">تصدير الآن</button></div>`;
};
function backupUI() {
  const l = bkinfo.lastExport;
  return `<div class="page"><div class="warn">⚠️ النسخ التلقائية والمحلية محفوظة داخل متصفح هذا الجهاز فقط، وقد تضيع بمسح بيانات المتصفح أو فورمات الجهاز. للحماية الفعلية صدّر نسخة JSON واحفظها على فلاشة خارجية بانتظام.</div>
<p>آخر تصدير يدوي: <b>${l ? new Date(l).toLocaleString("ar-EG") : "لم يتم بعد"}</b></p>
<div class="row"><button class="p" data-a="bkexport">تصدير نسخة احتياطية (JSON)</button><button data-a="bknow">إنشاء نسخة محلية الآن</button></div>
<label>استيراد نسخة من ملف JSON واستعادتها<input type="file" id="bkfile" accept=".json,application/json"></label>
<p><small>عند التصدير يظهر لك اختيار المكان والاسم. إن لم يدعم متصفحك ذلك فعّل «اسأل أين يتم حفظ كل ملف» من إعدادات التنزيلات.</small></p></div>`;
}
function bkTableUI() {
  return `<div class="bkwrap"><table><thead><tr><th>التاريخ والوقت</th><th>النوع</th><th>الأفراد</th><th>إجراءات</th></tr></thead><tbody>${bklist.map((b) => `<tr><td>${new Date(b.time).toLocaleString("ar-EG")}</td><td>${KIND[b.kind] || esc(b.kind)}</td><td>${b.counts.personnel}</td><td><button data-a="bkrestore" data-id="${b.id}">استعادة</button> <button data-a="bkdl" data-id="${b.id}">تنزيل</button> <button data-a="bkdel" data-id="${b.id}">حذف نسخة</button></td></tr>`).join("") || '<tr><td colspan="4">لا توجد نسخ محلية بعد</td></tr>'}</tbody></table></div>`;
}
const bkListUI = () =>
  `<h3>النسخ المحلية (آخر 30 نسخة)</h3>${bkTableUI()}<p><button type="button" data-a="close">إغلاق</button></p>`;
async function reloadBklist() {
  bklist = (await rawAll("backups")).sort((a, b) => b.time - a.time);
}
async function delBackup(id) {
  const b = bklist.find((x) => x.id === id);
  if (
    !b ||
    !confirm(
      `حذف النسخة المحلية المؤرخة ${new Date(b.time).toLocaleString("ar-EG")}؟`,
    )
  )
    return;
  await new Promise((ok, no) => {
    const tx = db.transaction(["backups", "bkdata"], "readwrite");
    tx.objectStore("backups").delete(id);
    tx.objectStore("bkdata").delete(id);
    tx.oncomplete = ok;
    tx.onerror = () => no(tx.error);
  });
  await reloadBklist();
  render();
}

/* ===== النسخ الاحتياطي التلقائي إلى مجلد على الكمبيوتر ===== */
let ab = {
    enabled: false,
    dirName: "",
    lastOk: 0,
    lastDay: "",
    lastTry: 0,
    status: "idle",
    message: "",
    pending: false,
    conn: "none",
  },
  abHandle = null,
  abDb = null,
  abBusy = false,
  abQueued = false,
  abTimer = 0,
  abAlerted = "",
  abPermBusy = false,
  abGestureArmed = false;
const AB_STORES = ["svcRecords", "svcExclusions", "svcDrafts", "svcSettings"],
  abSupported = () => typeof window.showDirectoryPicker === "function",
  abFile = (day) => `AutoBackup_${day}.json`,
  abErrText = (e) =>
    e?.name === "NotFoundError"
      ? "الفولدر أو وحدة التخزين غير متاحة حاليًا (ربما تم حذف الفولدر أو فصل الفلاشة)"
      : e?.name === "NotAllowedError"
        ? "لا يوجد إذن بالكتابة داخل الفولدر — يجب إعادة منح الإذن"
        : e?.name === "NoModificationAllowedError"
          ? "ملف النسخة مشغول أو مفتوح للقراءة فقط من برنامج آخر"
          : e?.name === "InvalidStateError" || e?.name === "TypeError"
            ? "الفولدر غير متاح حاليًا"
            : e?.message || String(e);
function openFsDB() {
  return new Promise((ok, no) => {
    const r = indexedDB.open("strength_fs", 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains("handles"))
        d.createObjectStore("handles", { keyPath: "id" });
      if (!d.objectStoreNames.contains("state"))
        d.createObjectStore("state", { keyPath: "id" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
function abSaveState() {
  if (!abDb) return Promise.resolve();
  return new Promise((res) => {
    try {
      const tx = abDb.transaction("state", "readwrite");
      tx.objectStore("state").put({
        id: "ab",
        enabled: ab.enabled,
        dirName: ab.dirName,
        lastOk: ab.lastOk,
        lastDay: ab.lastDay,
        lastTry: ab.lastTry,
        status: ab.status,
        message: ab.message,
        pending: ab.pending,
      });
      tx.oncomplete = res;
      tx.onerror = tx.onabort = res;
    } catch {
      res();
    }
  });
}
async function abStoreHandle(h) {
  if (!abDb)
    try {
      abDb = await openFsDB();
    } catch (_) {}
  if (!abDb) return false;
  const stored = await new Promise((res) => {
    try {
      const tx = abDb.transaction("handles", "readwrite");
      tx.objectStore("handles").put({ id: "dir", handle: h });
      tx.oncomplete = () => res(true);
      tx.onerror = tx.onabort = () => res(false);
    } catch {
      res(false);
    }
  });
  if (!stored) return false;
  try {
    const back = await new Promise((res) => {
      const r = abDb.transaction("handles").objectStore("handles").get("dir");
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    });
    return !!(back && back.handle && back.handle.name === h.name);
  } catch {
    return false;
  }
}
const abActivation = () => {
  try {
    return !!(navigator.userActivation && navigator.userActivation.isActive);
  } catch {
    return false;
  }
};
async function abRequestPerm(h) {
  if (!h || typeof h.requestPermission !== "function") return "prompt";
  try {
    return (await h.requestPermission({ mode: "readwrite" })) || "prompt";
  } catch (e) {
    return e && e.name === "SecurityError" ? "prompt" : "error";
  }
}
async function abPerm(h, ask) {
  if (!h) return "none";
  try {
    if (typeof h.queryPermission === "function") {
      let p = await h.queryPermission({ mode: "readwrite" });
      if (p !== "granted" && ask) p = await abRequestPerm(h);
      return p || "prompt";
    }
    return "granted";
  } catch (e) {
    return "error";
  }
}
function abArmGesture() {
  if (abGestureArmed) return;
  abGestureArmed = true;
  const h = (e) => {
    if (!abHandle || ab.conn !== "restoring" || abPermBusy) return;
    if (
      e &&
      e.target &&
      e.target.closest &&
      e.target.closest(
        '[data-a="abgrant"],[data-a="abtest"],[data-a="abnow"],[data-a="abpick"]',
      )
    )
      return;
    abRestorePermission(true).catch(() => {});
  };
  window.addEventListener("click", h, true);
  window.addEventListener("keydown", h, true);
}
async function abGranted(reason, ask) {
  ab.conn = "granted";
  abAlerted = "";
  if (ab.status === "perm" || /بانتظار استعادة إذن|انتهى إذن|لم يتم منح/.test(ab.message))
    ab.status = "idle";
  ab.message = "تم استعادة إذن الوصول للفولدر «" + (ab.dirName || "") + "».";
  ab.pending = !!ab.enabled;
  await abSaveState();
  abUIUpdate();
  if (ab.enabled) await abSync(reason || "restore", !!ask);
}
async function abRestorePermission(fromGesture) {
  if (!abHandle || abPermBusy) return;
  if (ab.conn === "granted") {
    if (ab.enabled && ab.pending) abTouch("restore");
    return;
  }
  const active = fromGesture || abActivation();
  if (!active) {
    const p = await abPerm(abHandle, false);
    if (p === "granted") {
      await abGranted("restore", false);
      return;
    }
    if (p === "prompt" && ab.enabled) {
      ab.conn = "restoring";
      ab.status = ab.status === "perm" ? "idle" : ab.status;
      ab.message =
        "بانتظار استعادة إذن الوصول للفولدر «" +
        (ab.dirName || "") +
        "». سيُطلب تجديد الإذن عند أول تفاعل مع البرنامج.";
      ab.pending = true;
      await abSaveState();
      abUIUpdate();
      abArmGesture();
      return;
    }
    ab.conn = p;
    if (p === "prompt") {
      if (!ab.enabled) {
        ab.status = ab.status === "perm" ? "idle" : ab.status;
        if (ab.message === "")
          ab.message = "النسخ التلقائي إلى المجلد متوقف.";
        await abSaveState();
        abUIUpdate();
        return;
      }
    }
    ab.status = "perm";
    ab.message =
      p === "denied"
        ? "تم رفض إذن الوصول للفولدر «" +
          (ab.dirName || "") +
          "». اضغط «إعادة منح إذن الوصول» لمنحه مرة أخرى."
        : "تعذّر التحقق من إذن الوصول للفولدر «" + (ab.dirName || "") + "».";
    ab.pending = true;
    await abSaveState();
    abUIUpdate();
    return;
  }
  abPermBusy = true;
  try {
    let p = await abRequestPerm(abHandle);
    if (p !== "granted" && p !== "denied") {
      p = await abPerm(abHandle, false);
      if (p !== "granted" && abActivation()) p = await abRequestPerm(abHandle);
    }
    if (p === "granted") {
      await abGranted(fromGesture ? "user" : "restore", fromGesture);
      return;
    }
    ab.conn = p === "denied" ? "denied" : p === "error" ? "error" : "prompt";
    ab.status = "perm";
    ab.message =
      ab.conn === "denied"
        ? "تم رفض إذن الوصول للفولدر «" +
          (ab.dirName || "") +
          "». اضغط «إعادة منح إذن الوصول» لمنحه مرة أخرى."
        : ab.conn === "error"
          ? "تعذّر التحقق من إذن الوصول للفولدر «" + (ab.dirName || "") + "»."
          : "لم يتم منح إذن الوصول للفولدر «" +
            (ab.dirName || "") +
            "». اضغط «إعادة منح إذن الوصول» لمنحه مرة أخرى.";
    ab.pending = true;
    await abSaveState();
    abUIUpdate();
    if (fromGesture)
      alert(
        "تعذّر استعادة إذن الوصول للفولدر «" +
          (ab.dirName || "") +
          "». " +
          ab.message +
          " بيانات البرنامج محفوظة بأمان ولم تتأثر.",
      );
  } finally {
    abPermBusy = false;
  }
}
async function abGrant() {
  if (!abHandle) return abPick();
  if (abPermBusy) return;
  await abRestorePermission(true);
  if (ab.conn === "granted")
    alert(
      "تم استعادة إذن الوصول للفولدر «" +
        (ab.dirName || "") +
        "». " +
        (ab.message || ""),
    );
}
async function abPayload() {
  const stores = await snapshot(),
    services = {};
  for (const n of AB_STORES) services[n] = await rawAll(n);
  const now = new Date().toISOString();
  return {
    app: "strength-personnel",
    version: 1,
    created: now,
    updated: now,
    auto: true,
    day: ymd(new Date()),
    stores,
    services,
  };
}
async function abWriteFile(h, obj) {
  const name = abFile(obj.day);
  let fh = await h.getFileHandle(name, { create: true }),
    prev = "";
  try {
    prev = await (await fh.getFile()).text();
  } catch (_) {}
  const w = await fh.createWritable();
  try {
    await w.write(JSON.stringify(obj));
    await w.close();
  } catch (e) {
    try {
      await w.abort();
    } catch (_) {}
    throw e;
  }
  let ok = false,
    why = "";
  try {
    const back = JSON.parse(await (await fh.getFile()).text()),
      v = validateBackup(back);
    ok = !!(
      v.ok &&
      back.day === obj.day &&
      back.updated === obj.updated &&
      back.stores.personnel.length === obj.stores.personnel.length &&
      back.stores.statuses.length === obj.stores.statuses.length &&
      back.stores.history.length === obj.stores.history.length &&
      Array.isArray(back.services?.svcRecords) &&
      back.services.svcRecords.length === obj.services.svcRecords.length
    );
    if (!ok) why = v.ok ? "الملف المكتوب لا يطابق البيانات الحالية" : v.err;
  } catch (e) {
    why = abErrText(e);
  }
  if (ok) return { ok: true, name, created: !prev };
  if (prev) {
    try {
      const w2 = await fh.createWritable();
      await w2.write(prev);
      await w2.close();
    } catch (_) {}
  }
  return { ok: false, name, err: "فشل التحقق من سلامة الملف: " + why };
}
async function abDoSync(reason, ask) {
  ab.lastTry = Date.now();
  let perm = await abPerm(abHandle, false);
  if (perm !== "granted" && perm !== "error" && (ask || abActivation()))
    perm = await abRequestPerm(abHandle);
  ab.conn = perm;
  if (perm !== "granted") {
    ab.status = "perm";
    ab.message =
      perm === "denied"
        ? "تم رفض إذن الوصول للفولدر «" + (ab.dirName || "") + "». اضغط «اختبار الوصول للفولدر» لإعادة منح الإذن."
        : perm === "error"
          ? "تعذّر التحقق من إذن الوصول للفولدر «" + (ab.dirName || "") + "»."
          : "انتهى إذن الوصول للفولدر «" + (ab.dirName || "") + "». اضغط «اختبار الوصول للفولدر» لإعادة منح الإذن.";
    ab.pending = true;
    await abSaveState();
    abUIUpdate();
    return { ok: false, msg: ab.message + " بيانات البرنامج محفوظة بأمان ولم تتأثر." };
  }
  const obj = await abPayload(),
    day = obj.day,
    name = abFile(day);
  let existed = false;
  try {
    const f0 = await abHandle.getFileHandle(name),
      p0 = JSON.parse(await (await f0.getFile()).text());
    existed = true;
    if (p0 && p0.day === day && typeof p0.created === "string")
      obj.created = p0.created;
  } catch (_) {}
  const v = validateBackup(obj);
  if (!v.ok) {
    ab.status = "err";
    ab.message = "تعذّر تجهيز محتوى النسخة: " + v.err;
    ab.pending = true;
    await abSaveState();
    abUIUpdate();
    return { ok: false, msg: ab.message };
  }
  const wr = await abWriteFile(abHandle, obj);
  if (!wr.ok) {
    ab.status = "err";
    ab.message =
      "تعذّر تحديث النسخة «" + name + "»: " + wr.err + ". النسخة السابقة محفوظة كما هي.";
    ab.pending = true;
    await abSaveState();
    abUIUpdate();
    return { ok: false, msg: ab.message + " بيانات البرنامج محفوظة بأمان." };
  }
  ab.status = "ok";
  ab.lastOk = Date.now();
  ab.lastDay = day;
  ab.pending = false;
  ab.message =
    (existed ? "تم تحديث نسخة اليوم " : "تم إنشاء نسخة اليوم ") +
    wr.name +
    " بنجاح (" +
    obj.stores.personnel.length +
    " فرد).";
  await abSaveState();
  abUIUpdate();
  return { ok: true, msg: ab.message, name: wr.name };
}
async function abSync(reason = "change", ask = false) {
  if (!abHandle)
    return { ok: false, msg: "لم يتم تحديد مجلد للنسخ الاحتياطي التلقائي بعد." };
  if (!ask && ab.conn === "restoring") {
    ab.pending = true;
    abArmGesture();
    return { ok: false, msg: "بانتظار استعادة إذن الوصول للفولدر." };
  }
  if (abBusy) {
    abQueued = true;
    return { ok: false, queued: true, msg: "جارٍ تحديث النسخة بالفعل..." };
  }
  abBusy = true;
  let res;
  try {
    res = await abDoSync(reason, ask);
  } catch (e) {
    if (e && e.name === "NotAllowedError") ab.conn = "prompt";
    ab.status = "err";
    ab.lastTry = Date.now();
    ab.message = "تعذّر تحديث النسخة: " + abErrText(e) + ". النسخة السابقة محفوظة كما هي.";
    ab.pending = true;
    await abSaveState();
    abUIUpdate();
    res = { ok: false, msg: ab.message + " بيانات البرنامج محفوظة بأمان." };
  } finally {
    abBusy = false;
  }
  if (res.ok) abAlerted = "";
  else if (!res.queued && reason !== "user" && abAlerted !== res.msg) {
    abAlerted = res.msg;
    alert(res.msg);
  }
  if (abQueued) {
    abQueued = false;
    abTouch();
  }
  return res;
}
function abTouch(reason) {
  if (!ab.enabled || !abHandle) return;
  ab.pending = true;
  if (ab.conn === "restoring") {
    abArmGesture();
    return;
  }
  if (abTimer) clearTimeout(abTimer);
  abTimer = setTimeout(() => {
    abTimer = 0;
    abSync(reason || "change", false).catch(() => {});
  }, 700);
}
function abRetry() {
  if (!db || !ab.enabled || !abHandle || abBusy || abTimer) return;
  if (ab.conn === "restoring") {
    abArmGesture();
    return;
  }
  if (ab.status === "ok" && !ab.pending) return;
  abSync("retry", false).catch(() => {});
}
function abUIUpdate() {
  const box = $("#abBox");
  if (box) box.innerHTML = abUI();
}
function abUI() {
  const sup = abSupported(),
    conn = !abHandle ? "none" : ab.conn || "prompt",
    lbl =
      {
        none: "لم يتم اختيار مجلد",
        granted: "متصل — الوصول للفولدر متاح",
        restoring: "جارٍ التحقق من إذن الوصول للفولدر…",
        prompt: "يلزم إعادة منح إذن الوصول للفولدر",
        denied: "الإذن مرفوض — يجب إعادة منحه",
        error: "تعذّر الوصول للفولدر حاليًا",
      }[conn] || conn,
    dir = ab.dirName || (abHandle && abHandle.name) || "";
  return `<h2>النسخ الاحتياطي التلقائي إلى مجلد</h2><div class="page ab">
<p class="hint">عند تحديد مجلد على الكمبيوتر يُنشئ البرنامج داخله ملف <bdi>AutoBackup_YYYY-MM-DD.json</bdi> بتاريخ كل يوم، ويُحدِّث ملف اليوم نفسه تلقائيًا بعد أي تعديل في البيانات (إضافة/تعديل/حذف الأفراد، الحالات، الإجازات، الخدمات اليومية...). لا تُحذف نسخ الأيام السابقة أبدًا، ولا يتأثر نظام النسخ الاحتياطي الحالي.</p>
${sup ? "" : '<div class="warn" role="alert">المتصفح الحالي أو طريقة فتح البرنامج لا تدعم اختيار مجلد على الكمبيوتر. استخدم Google Chrome أو Microsoft Edge وافتح البرنامج عبر start.bat.</div>'}
<div class="row"><label class="inl"><input type="checkbox" id="abEn" data-ab="enabled" ${ab.enabled ? "checked" : ""}> النسخ التلقائي إلى المجلد مُفعّل</label></div>
<table class="info"><tbody>
<tr><th>مجلد النسخ الاحتياطي التلقائي</th><td>${dir ? `<b>${esc(dir)}</b>` : "لم يتم اختيار مجلد"} <button type="button" data-a="abpick">${dir ? "📁 تغيير المجلد" : "📁 اختيار مجلد"}</button></td></tr>
<tr><th>حالة الاتصال</th><td><span class="stbadge ab-${conn}">${lbl}</span></td></tr>
<tr><th>تاريخ ووقت آخر تحديث ناجح</th><td>${ab.lastOk ? new Date(ab.lastOk).toLocaleString("ar-EG") + (ab.lastDay ? ` — ملف <bdi>${esc(abFile(ab.lastDay))}</bdi>` : "") : "لم يتم بعد"}</td></tr>
<tr><th>حالة آخر عملية نسخ</th><td>${esc(ab.message || "لم تُنفَّذ عملية بعد")}${ab.pending ? ' <span class="stbadge ab-warn">بانتظار التحديث</span>' : ""}</td></tr>
</tbody></table>
<div class="row">${abHandle && conn !== "granted" ? '<button type="button" class="p" data-a="abgrant">إعادة منح إذن الوصول</button>' : ""}<button type="button" class="p" data-a="abtest">اختبار الوصول للفولدر</button><button type="button" data-a="abnow">إنشاء نسخة الآن</button></div>
<p class="hint">عند تشغيل البرنامج يتم استعادة إذن الوصول المحفوظ تلقائيًا. إذا احتاج المتصفح إلى تأكيد جديد فسيُطلب منك عند أول تفاعل مع البرنامج، أو يمكنك الضغط على «إعادة منح إذن الوصول» واختيار «السماح». لا حاجة لاختيار المجلد من جديد.</p>
</div>`;
}
async function abPick() {
  if (!abSupported())
    return alert(
      "اختيار مجلد على الكمبيوتر غير مدعوم في هذا المتصفح أو طريقة فتح البرنامج الحالية.\nاستخدم Google Chrome أو Microsoft Edge وافتح البرنامج عبر start.bat (http://localhost) بدل فتح الملف مباشرة.",
    );
  let h;
  try {
    h = await window.showDirectoryPicker({ id: "afraad-auto-backup", mode: "readwrite" });
  } catch (e) {
    if (e && e.name === "AbortError") return;
    return alert("تعذّر اختيار المجلد: " + abErrText(e));
  }
  if (!h) return;
  abHandle = h;
  ab.dirName = h.name || "";
  ab.enabled = true;
  abAlerted = "";
  ab.conn = await abPerm(h, true);
  ab.status = "idle";
  ab.message = "تم ربط المجلد «" + ab.dirName + "» وجارٍ إنشاء نسخة اليوم...";
  await abStoreHandle(h);
  await abSaveState();
  abUIUpdate();
  const res = await abSync("user", true);
  alert(
    res.ok
      ? "تم ربط المجلد «" + ab.dirName + "».\n" + res.msg
      : "تم حفظ المجلد «" + ab.dirName + "» لكن " + res.msg,
  );
}
async function abTest() {
  if (!abHandle)
    return alert("لم يتم اختيار مجلد بعد. اضغط «📁 اختيار مجلد» أولًا.");
  const perm = await abPerm(abHandle, true);
  ab.conn = perm;
  if (perm !== "granted") {
    ab.status = "perm";
    ab.message =
      perm === "denied"
        ? "تم رفض إذن الوصول للفولدر «" + (ab.dirName || "") + "». أعد المحاولة واختر «السماح»."
        : "لم يتم منح إذن الوصول للفولدر «" + (ab.dirName || "") + "». يجب إعادة منح الإذن.";
    ab.pending = true;
    await abSaveState();
    abUIUpdate();
    return alert("تعذّر الوصول إلى مجلد «" + (ab.dirName || "") + "»: " + ab.message);
  }
  abAlerted = "";
  try {
    if (typeof abHandle.values === "function") await abHandle.values().next();
  } catch (e) {
    ab.conn = "error";
    ab.status = "err";
    ab.message = "الفولدر «" + (ab.dirName || "") + "» غير متاح حاليًا: " + abErrText(e);
    ab.pending = true;
    await abSaveState();
    abUIUpdate();
    return alert(ab.message);
  }
  if (ab.enabled) {
    const res = await abSync("user", true);
    return alert(
      res.ok
        ? "الوصول للفولدر «" + ab.dirName + "» يعمل، و" + res.msg
        : "الوصول للفولدر «" + ab.dirName + "» يعمل، لكن " + res.msg,
    );
  }
  ab.status = "idle";
  ab.message = "الوصول للفولدر «" + ab.dirName + "» متاح (النسخ التلقائي متوقف).";
  await abSaveState();
  abUIUpdate();
  alert("الوصول للفولدر «" + ab.dirName + "» يعمل.");
}
async function abNow() {
  if (!abHandle)
    return alert("لم يتم اختيار مجلد بعد. اضغط «📁 اختيار مجلد» أولًا.");
  if (bkBusy) return alert("عملية أخرى قيد التنفيذ، انتظر قليلًا");
  if (abBusy) return alert("جارٍ تحديث النسخة بالفعل، انتظر لحظة");
  const res = await abSync("user", true);
  alert(res.ok ? res.msg : "تعذّر إنشاء النسخة: " + res.msg);
}
async function abToggle(on) {
  if (on && !abHandle) {
    const cb = $("#abEn");
    if (cb) cb.checked = false;
    return abPick();
  }
  ab.enabled = !!on;
  abAlerted = "";
  ab.status = "idle";
  ab.message = ab.enabled
    ? "النسخ التلقائي إلى المجلد مُفعّل، جارٍ تحديث نسخة اليوم..."
    : "النسخ التلقائي إلى المجلد متوقف.";
  await abSaveState();
  abUIUpdate();
  if (ab.enabled) {
    const res = await abSync("user", true);
    if (!res.ok) alert(res.msg);
  }
}
async function abInit() {
  try {
    abDb = await openFsDB();
    const rd = (store, key) =>
      new Promise((ok) => {
        try {
          const r = abDb.transaction(store).objectStore(store).get(key);
          r.onsuccess = () => ok(r.result);
          r.onerror = () => ok(null);
        } catch {
          ok(null);
        }
      });
    const h = await rd("handles", "dir"),
      st = await rd("state", "ab");
    if (st) {
      ab.enabled = !!st.enabled;
      ab.dirName = st.dirName || "";
      ab.lastOk = +st.lastOk || 0;
      ab.lastDay = st.lastDay || "";
      ab.lastTry = +st.lastTry || 0;
      ab.status = st.status || "idle";
      ab.message = st.message || "";
      ab.pending = !!st.pending;
      if (
        ab.status === "perm" ||
        /انتهى إذن|يلزم إعادة منح|لم يتم منح|تم رفض إذن|NotAllowedError/.test(
          ab.message,
        )
      ) {
        ab.status = "idle";
        ab.message = "";
        ab.pending = true;
      }
    }
    abHandle = h && h.handle ? h.handle : null;
    if (abHandle) {
      ab.dirName = abHandle.name || ab.dirName || "";
      ab.conn = "restoring";
      abUIUpdate();
      await abRestorePermission(false);
    } else {
      ab.conn = "none";
      abUIUpdate();
    }
  } catch (e) {
    /* ميزة المجلد لا تعطل البرنامج إذا تعذر فتح قاعدة الإعدادات الإضافية */
  }
}

function notifUI() {
  const N = {
    leaveOn: true,
    leaveDays: 1,
    disOn: true,
    disDays: 30,
    ...(prefs.notif || {}),
  };
  return `<div class="page"><div class="row"><label class="inl"><input type="checkbox" data-nf="leaveOn" ${N.leaveOn ? "checked" : ""}> تنبيهات انتهاء الإجازة</label><label>قبل الانتهاء بـ (أيام)<input type="number" min="0" max="30" data-nf="leaveDays" value="${N.leaveDays}"></label></div>
<div class="row"><label class="inl"><input type="checkbox" data-nf="disOn" ${N.disOn ? "checked" : ""}> تنبيهات اقتراب التسريح</label><label>قبل التسريح بـ (أيام)<input type="number" min="1" max="365" data-nf="disDays" value="${N.disDays}"></label></div>
<p><small>التنبيهات المخفية تُدار من أيقونة الإشعارات (زر العين المشطوبة).</small></p></div>`;
}
const infoUI = () =>
  `<div class="page"><table><tbody><tr><td>التطبيق</td><td>إدارة أفراد 335 (يعمل دون إنترنت)</td></tr><tr><td>الإصدار</td><td>1.0 — المرحلة 7</td></tr><tr><td>مكان التخزين</td><td>IndexedDB داخل متصفح هذا الجهاز</td></tr><tr><td>الأفراد / الحالات</td><td>${people.length} / ${statuses.length}</td></tr><tr><td>سجل التحركات</td><td>${hist.length}</td></tr><tr><td>النسخ المحلية</td><td>${bklist.length} من 30</td></tr></tbody></table></div>`;
function statusSettings() {
  return `<h2>إدارة الحالات والأماكن الخارجية</h2><p class="hint">الحالة «موجود» أساسية ولا يمكن حذفها. «الأماكن الخارجية» حالة ضمن قائمة الحالات تُستخدم لنقل الأفراد إليها. لا يمكن حذف حالة مستخدمة إلا بعد اختيار الحالة الجديدة لمن عليها. الحالة الافتراضية لأي فرد جديد هي «موجود».</p><div class="page">${[
    { id: "", name: "", type: "other" },
    ...statuses,
  ]
    .map(
      (s) =>
        `<div class="row" data-st="${esc(s.id)}"><input value="${esc(s.name)}" placeholder="اسم حالة أو مكان جديد" ${s.id === "موجود" ? "disabled" : ""}><select ${s.id === "موجود" ? "disabled" : ""}>${Object.entries(
          TYPES,
        )
          .map(
            ([k, v]) =>
              `<option value="${k}" ${k === s.type ? "selected" : ""}>${v}</option>`,
          )
          .join(
            "",
          )}</select><input type="color" class="cl" value="${s.color || "#cccccc"}" ${s.id === "موجود" ? "disabled" : ""}>${s.id === "موجود" ? "" : `<button data-a="nocol" title="بدون لون">×</button><button data-a="sst">${s.id ? "حفظ" : "إضافة"}</button>${s.id ? '<button data-a="dst">حذف</button>' : ""}`}</div>`,
    )
    .join("")}</div>`;
}
function dataSettings() {
  return `<h2>إعدادات البيانات</h2><div class="page"><div class="warn" role="alert">⚠️ جميع البيانات محفوظة محليًا داخل متصفح هذا الجهاز (IndexedDB) ولا تُرفع إلى أي مكان. مسح بيانات المتصفح أو إعدادات الموقع، أو فورمات الجهاز، أو استخدام متصفح آخر قد يؤدي إلى فقدان كل البيانات. احتفظ دائمًا بنسخة خارجية حديثة على فلاشة أو قرص خارجي.</div>${infoUI()}<h3>دليل النسخ الاحتياطي الدوري</h3><ul class="hint"><li>افتح صفحة «النسخ الاحتياطي والاستعادة» واضغط «تصدير نسخة احتياطية (JSON)».</li><li>اختر مكانًا خارج الجهاز (فلاشة أو قرص خارجي) واحفظ الملف باسم واضح.</li><li>كرر ذلك أسبوعيًا أو بعد أي إدخال كبير، واحتفظ بأكثر من نسخة في أماكن مختلفة.</li><li>النسخ المحلية داخل البرنامج للتسهيل فقط ولا تُغني عن التصدير الخارجي.</li><li>للاستعادة على جهاز آخر: انسخ ملف JSON ثم استورده من صفحة النسخ الاحتياطي والاستعادة.</li></ul><p><button type="button" class="p" data-v="backup">الانتقال إلى النسخ الاحتياطي والاستعادة</button></p></div>`;
}
function customUI() {
  const u = uiPref();
  return `<h2>تخصيص البرنامج</h2><div class="page"><fieldset class="pset"><legend>إعدادات العرض</legend>
<div class="row"><label>حجم الخط<select data-ui="font"><option value="sm" ${u.font === "sm" ? "selected" : ""}>صغير</option><option value="md" ${u.font === "md" ? "selected" : ""}>متوسط</option><option value="lg" ${u.font === "lg" ? "selected" : ""}>كبير</option></select></label></div>
<label class="inl"><input type="checkbox" data-ui="density" ${u.density === "compact" ? "checked" : ""}> جداول مضغوطة (مسافات أقل)</label>
<label class="inl"><input type="checkbox" data-ui="showDuty" ${u.showDuty ? "checked" : ""}> إظهار جدول الخدمة / النوبتجي في لوحة التحكم</label>
</fieldset><h3>تفضيلات الإشعارات</h3>${notifUI()}</div>`;
}
function settings() {
  const tabs = [
    ["status", "إدارة الحالات"],
    ["data", "إعدادات البيانات"],
    ["custom", "تخصيص البرنامج"],
  ];
  if (setTab === "print") setTab = "status";
  return (
    `<h1>الإعدادات</h1><div class="tabs">${tabs.map(([k, v]) => `<button type="button" data-setab="${k}" class="${setTab === k ? "on" : ""}">${v}</button>`).join("")}</div>` +
    (setTab === "status"
      ? statusSettings()
      : setTab === "data"
        ? dataSettings()
        : customUI())
  );
}
async function saveStatus(row) {
  const id = row.dataset.st,
    name = row.querySelector("input").value.trim(),
    type = row.querySelector("select").value;
  if (!name) return alert("أدخل الاسم");
  if (
    statuses.some((s) => s.id !== id && s.name === name) ||
    name === "موجودين بالكتيبة"
  )
    return alert("الاسم مستخدم");
  const old = statuses.find((s) => s.id === id);
  if (
    old &&
    type === "leave" &&
    old.type !== "leave" &&
    people.some((p) => p.status === id)
  )
    return alert(
      "لا يمكن تحويلها إلى إجازة وبها أفراد بلا تواريخ. انقلهم أولًا",
    );
  const nid = id || crypto.randomUUID(),
    ds = row.querySelector(".ds"),
    cl = row.querySelector(".cl"),
    desc = ds ? ds.value.trim() : old?.desc || "",
    color = cl
      ? row.dataset.none
        ? ""
        : row.dataset.t
          ? cl.value
          : old?.color || ""
      : old?.color || "";
  await write((_, s) =>
    s.put({
      ...(old || {}),
      id: nid,
      name,
      type,
      desc,
      color,
      order: old ? old.order : Math.max(0, ...statuses.map((x) => x.order)) + 1,
    }),
  );
  await refresh();
  flash(nid);
}
function flash(id) {
  const r = $$("[data-st]").find((x) => x.dataset.st === id);
  if (!r) return;
  r.classList.add("saved");
  const m = document.createElement("b");
  m.className = "ok";
  m.textContent = "✓ تم الحفظ";
  r.append(m);
  setTimeout(() => {
    r.classList.remove("saved");
    m.remove();
  }, 1600);
}
async function delStatus(id) {
  const used = people.filter((p) => p.status === id);
  if (!used.length) {
    if (!confirm(`حذف «${st(id).name}»؟`)) return;
    await write((_, s) => s.delete(id));
    return refresh();
  }
  $("#f").innerHTML =
    `<p>${used.length} من الأفراد على «${esc(st(id).name)}». اختر حالتهم الجديدة:</p><select id="to">${options(
      "موجود",
      statuses.filter((s) => s.id !== id && s.type !== "leave"),
    )}</select> <button class="p" data-a="move" data-id="${esc(id)}">نقل وحذف</button> <button type="button" data-a="close">إلغاء</button>`;
  $("dialog").showModal();
}
async function reassign(id) {
  const to = $("#to").value;
  await write((ps, ss, h) => {
    people
      .filter((p) => p.status === id)
      .forEach((p) => {
        const n = { ...p, status: to };
        back(p, n);
        ps.put(n);
        logP(h, p, n);
      });
    ss.delete(id);
  });
  $("dialog").close();
  await refresh();
}

const daysLeft = (iso) => {
  const n = new Date(),
    [y, m, d] = iso.split("-");
  return Math.round(
    (Date.UTC(y, m - 1, d) -
      Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) /
      864e5,
  );
};
function allAlerts() {
  const N = {
      leaveOn: true,
      leaveDays: 1,
      disOn: true,
      disDays: 30,
      ...(prefs.notif || {}),
    },
    out = [];
  for (const p of people) {
    const who = p.name || p.mil || "بدون اسم",
      cat = CATS[p.cat];
    if (N.leaveOn && leave(p) && p.to) {
      const n = daysLeft(p.to);
      if (n <= N.leaveDays) {
        const kind = n < 0 ? "expired" : n ? "soon" : "today";
        out.push({
          id: p.id,
          key: `${p.id}|${p.to}|${kind}`,
          bad: n < 0,
          who,
          cat,
          msg:
            n < 0
              ? "انتهت الإجازة"
              : n === 1
                ? "تنتهي الإجازة غدًا"
                : n
                  ? `تنتهي الإجازة بعد ${n} أيام`
                  : "تنتهي الإجازة اليوم",
          to: p.to,
          lbl: "تاريخ الانتهاء",
          act: "تحديث الحالة",
        });
      }
    }
    if (N.disOn && p.discharge) {
      const n = daysLeft(p.discharge);
      if (n <= N.disDays) {
        const kind = n < 0 ? "dpast" : n ? "dsoon" : "dtoday";
        out.push({
          id: p.id,
          key: `${p.id}|${p.discharge}|${kind}`,
          bad: n < 0,
          who,
          cat,
          msg:
            n < 0
              ? "تجاوز تاريخ التسريح"
              : n
                ? `يقترب التسريح (بعد ${n} يومًا)`
                : "التسريح اليوم",
          to: p.discharge,
          lbl: "تاريخ التسريح",
          act: "التفاصيل",
          full: 1,
        });
      }
    }
  }
  return out.sort((a, b) => a.to.localeCompare(b.to));
}
const alertItems = () => allAlerts().filter((i) => !dismissed.has(i.key)),
  hiddenItems = () => allAlerts().filter((i) => dismissed.has(i.key));
let showHidden = false;
const ICO = (p) =>
    `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`,
  EYE = ICO(
    '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  ),
  EYEOFF = ICO(
    '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
  );
const atxt = (i) =>
  `<b>${esc(i.who)}</b> <small>(${i.cat})</small><span>${i.msg} — ${i.lbl} <bdi>${fmt(i.to, !i.full)}</bdi></span>`;
function alerts() {
  const it = alertItems(),
    hid = hiddenItems(),
    un = it.filter((i) => !readKeys.has(i.key)).length;
  $("#bd").textContent = un;
  $("#bd").hidden = !un;
  $("#mr").hidden = showHidden;
  $("#mr").disabled = !un;
  const b = $("#hv");
  b.innerHTML = EYEOFF + (hid.length ? `<small>${hid.length}</small>` : "");
  b.disabled = !hid.length && !showHidden;
  b.setAttribute("aria-pressed", showHidden);
  b.classList.toggle("on", showHidden);
  $("#dt").textContent = showHidden ? "التنبيهات المخفية" : "الإشعارات";
  $("#dl").innerHTML = showHidden
    ? hid.length
      ? `<p class="empty"><button type="button" data-a="unhide">إعادة إظهار الكل</button></p>` +
        hid
          .map(
            (i) =>
              `<div class="itw"><div class="it hid">${atxt(i)}</div><button class="up" data-a="arestore" data-k="${esc(i.key)}" title="إظهار التنبيه" aria-label="إظهار التنبيه">${EYE}</button></div>`,
          )
          .join("")
      : '<p class="empty">لا توجد تنبيهات مخفية</p>'
    : it
        .map(
          (i) =>
            `<div class="itw"><button class="it ${readKeys.has(i.key) ? "" : "unread"} ${i.bad ? "bad" : ""}" data-a="aopen" data-id="${i.id}" data-k="${esc(i.key)}">${atxt(i)}</button><button class="up" data-a="open" data-id="${i.id}">${i.act}</button><button class="up" data-a="adismiss" data-k="${esc(i.key)}" title="إخفاء التنبيه دون حذف أي بيانات">إخفاء</button></div>`,
        )
        .join("") || '<p class="empty">لا توجد إشعارات</p>';
  if ($("#npage")) {
    $("#npage").innerHTML = alertListPage();
    const a = $("#ac-active"),
      h = $("#ac-hidden");
    if (a) a.textContent = it.length;
    if (h) h.textContent = hid.length;
  }
}
async function markRead(keys) {
  keys.forEach((k) => readKeys.add(k));
  await write((a, b, c, m) => m.put({ id: "read", keys: [...readKeys] }));
  alerts();
}
const SVC_PLACES = [
    ["gate", "بوابة"],
    ["ammo", "ذخيرة"],
    ["garage", "جراچ"],
  ],
  SVC_PERIODS = [
    [1, "الفترة الأولى"],
    [2, "الفترة الثانية"],
    [3, "الفترة الثالثة"],
  ],
  svcKey = (pl, per) => pl + "_" + per,
  svcSlotKeys = SVC_PLACES.flatMap(([pl]) =>
    SVC_PERIODS.map(([per]) => [svcKey(pl, per), pl, per]),
  ),
  svcToday = () => ymd(new Date()),
  dnum = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 864e5);
  },
  isoAdd = (iso, n) => {
    const d = new Date((dnum(iso) + n) * 864e5);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  },
  svcName = (p) =>
    [p.rank, p.name]
      .map((v) => (v || "").trim())
      .filter(Boolean)
      .join(" / ") ||
    p.mil ||
    "بدون اسم",
  svcOptLabel = (p) => svcName(p) + (p.mil ? " — " + p.mil : ""),
  svcPickLabel = (p) => svcOptLabel(p) + " — " + stName(p.status),
  svcPlaceName = (pl) => SVC_PLACES.find((x) => x[0] === pl)?.[1] || pl,
  svcPeriodName = (per) =>
    SVC_PERIODS.find((x) => x[0] === +per)?.[1] || per;
const swrite = (stores, fn) =>
  new Promise((ok, no) => {
    const t = db.transaction(stores, "readwrite");
    fn(stores.map((n) => t.objectStore(n)));
    t.oncomplete = () => {
      ok();
      abTouch();
    };
    t.onabort = () => {
      alert("تعذر الحفظ");
      no(t.error);
    };
  });
const svcExRec = (pid) => svcEx.find((e) => e.pid === pid),
  svcExActive = (e, day) => !!e && (!e.until || e.until >= day),
  svcIsExcluded = (pid, day) => svcExActive(svcExRec(pid), day),
  svcSoldiers = () => people.filter((p) => p.cat === "s"),
  svcEligible = (day = svcToday()) =>
    svcSoldiers().filter(
      (p) => p.status === "موجود" && !svcIsExcluded(p.id, day),
    );
function svcStats() {
  const day = svcToday(),
    fair = Math.max(1, Math.min(365, +svcSet.fairDays || 30)),
    by = new Map();
  svcRecords.forEach((r) => {
    if (!by.has(r.pid)) by.set(r.pid, []);
    by.get(r.pid).push(r.date);
  });
  const rows = svcSoldiers().map((p) => {
    const dates = (by.get(p.id) || []).slice().sort(),
      last = dates.length ? dates[dates.length - 1] : "",
      countDays = (n) =>
        dates.filter((d) => {
          const k = dnum(day) - dnum(d);
          return k >= 0 && k < n;
        }).length,
      excluded = svcIsExcluded(p.id, day);
    return {
      p,
      dates,
      last,
      total: dates.length,
      last30: countDays(30),
      win: countDays(fair),
      rest: last ? dnum(day) - dnum(last) : null,
      excluded,
      elig: p.status === "موجود" && !excluded,
    };
  });
  rows.sort(
    (a, b) =>
      (a.last ? 1 : 0) - (b.last ? 1 : 0) ||
      a.win - b.win ||
      a.total - b.total ||
      (a.last && b.last ? a.last.localeCompare(b.last) : 0) ||
      (a.p.order || 0) - (b.p.order || 0),
  );
  let rk = 0;
  rows.forEach((r) => (r.rank = r.elig ? ++rk : 0));
  return {
    rows: rows.filter((r) => r.elig).concat(rows.filter((r) => !r.elig)),
    fair,
    day,
  };
}
function svcSuggest() {
  const slots = {};
  svcStats()
    .rows.filter((r) => r.elig)
    .slice(0, svcSlotKeys.length)
    .forEach((r, i) => (slots[svcSlotKeys[i][0]] = r.p.id));
  return slots;
}
function svcCheck(slots, day = svcToday()) {
  const errs = [],
    elig = new Map(svcEligible(day).map((p) => [p.id, p])),
    seen = new Set();
  for (const [pl, pln] of SVC_PLACES)
    for (const [per, pern] of SVC_PERIODS) {
      const pid = slots?.[svcKey(pl, per)],
        slot = `${pln} / ${pern}`;
      if (!pid) {
        errs.push(`${slot}: خانة غير مكتملة`);
        continue;
      }
      const p = people.find((x) => x.id === pid);
      if (!elig.has(pid)) {
        let why = "غير مؤهل";
        if (!p) why = "محذوف من جدول الأفراد";
        else if (p.status !== "موجود") why = `الحالة «${stName(p.status)}»`;
        else if (svcIsExcluded(pid, day)) why = "مستثنى من الخدمات";
        errs.push(`${slot}: ${p ? svcName(p) : "جندي محذوف"} — ${why}`);
      }
      if (seen.has(pid))
        errs.push(`تكرار: ${p ? svcName(p) : "جندي"} مستخدم في أكثر من خانة`);
      seen.add(pid);
    }
  return errs;
}
const svcSaveDraft = (d) => {
  svcDraft = d;
  return swrite(["svcDrafts"], ([dr]) => dr.put(d)).catch(() => {});
};
async function svcRegen() {
  const day = svcToday();
  if (svcRecords.some((r) => r.date === day))
    return alert("تم اعتماد توزيع اليوم بالفعل");
  const has =
    svcDraft?.date === day &&
    Object.values(svcDraft.slots || {}).some(Boolean);
  if (has && !confirm("إعادة الاقتراح التلقائي واستبدال الاختيارات الحالية؟"))
    return;
  await svcSaveDraft({ date: day, slots: svcSuggest() });
  render();
}
async function svcApprove() {
  const day = svcToday();
  if (svcRecords.some((r) => r.date === day))
    return alert("تم اعتماد توزيع اليوم بالفعل");
  const slots = svcDraft?.date === day ? svcDraft.slots || {} : {},
    errs = svcCheck(slots, day);
  if (errs.length) return alert("لا يمكن اعتماد التوزيع:\n" + errs.join("\n"));
  if (!confirm(`اعتماد توزيع يوم ${fmt(day)} وحفظه في سجل الخدمات؟`)) return;
  const t = Date.now(),
    recs = [];
  for (const [pl] of SVC_PLACES)
    for (const [per] of SVC_PERIODS) {
      const p = people.find((x) => x.id === slots[svcKey(pl, per)]);
      recs.push({
        id: `${day}|${pl}|${per}`,
        date: day,
        place: pl,
        period: per,
        pid: p.id,
        pname: svcName(p),
        mil: p.mil || "",
        time: t,
      });
    }
  await swrite(["svcRecords", "svcDrafts"], ([rs, dr]) => {
    recs.forEach((r) => rs.put(r));
    dr.delete(day);
  });
  svcRecords = await rawAll("svcRecords");
  svcDraft = null;
  render();
  alert("تم اعتماد توزيع اليوم");
}
function svcEditStart() {
  const day = svcToday(),
    slots = {};
  svcRecords
    .filter((r) => r.date === day)
    .forEach((r) => (slots[svcKey(r.place, r.period)] = r.pid));
  if (!Object.keys(slots).length) return alert("لا يوجد توزيع معتمد لهذا اليوم");
  svcEditing = true;
  svcSaveDraft({ date: day, slots });
  render();
}
async function svcCancelEdit() {
  if (!confirm("إلغاء تعديل توزيع اليوم دون حفظ؟")) return;
  const day = svcToday();
  svcEditing = false;
  svcDraft = null;
  await swrite(["svcDrafts"], ([dr]) => dr.delete(day)).catch(() => {});
  render();
}
async function svcSaveEdit() {
  const day = svcToday();
  if (!svcRecords.some((r) => r.date === day))
    return alert("لا يوجد توزيع معتمد لهذا اليوم");
  const slots = svcDraft?.date === day ? svcDraft.slots || {} : {},
    errs = svcCheck(slots, day);
  if (errs.length) return alert("لا يمكن حفظ التعديلات:\n" + errs.join("\n"));
  if (!confirm(`حفظ التعديلات وتحديث سجل توزيع يوم ${fmt(day)}؟`)) return;
  const t = Date.now(),
    recs = [];
  for (const [pl] of SVC_PLACES)
    for (const [per] of SVC_PERIODS) {
      const p = people.find((x) => x.id === slots[svcKey(pl, per)]);
      recs.push({
        id: `${day}|${pl}|${per}`,
        date: day,
        place: pl,
        period: per,
        pid: p.id,
        pname: svcName(p),
        mil: p.mil || "",
        time: t,
      });
    }
  await swrite(["svcRecords", "svcDrafts"], ([rs, dr]) => {
    recs.forEach((r) => rs.put(r));
    dr.delete(day);
  });
  svcRecords = await rawAll("svcRecords");
  svcDraft = null;
  svcEditing = false;
  render();
  alert("تم حفظ التعديلات وتحديث سجل اليوم");
}
async function svcAddEx() {
  const pid = $("#sxP")?.value,
    p = people.find((x) => x.id === pid);
  if (!p) return alert("اختر جنديًا من جدول الجنود");
  const reason = ($("#sxR")?.value || "").trim(),
    mode = $("#sxM")?.value,
    until = mode === "date" ? $("#sxD")?.value || "" : "";
  if (mode === "date") {
    if (!until) return alert("اختر تاريخ انتهاء الاستثناء");
    if (until < svcToday())
      return alert("تاريخ الانتهاء يجب أن يكون اليوم أو بعده");
  }
  if (
    svcExActive(svcExRec(pid), svcToday()) &&
    !confirm(`«${svcName(p)}» مستثنى بالفعل. تحديث الاستثناء؟`)
  )
    return;
  await swrite(["svcExclusions"], ([es]) =>
    es.put({
      pid,
      pname: svcName(p),
      reason,
      until,
      createdAt: Date.now(),
    }),
  );
  svcEx = await rawAll("svcExclusions");
  render();
}
async function svcDelEx(pid) {
  if (!confirm("إلغاء استثناء هذا الجندي وإعادته إلى قائمة المؤهلين؟")) return;
  await swrite(["svcExclusions"], ([es]) => es.delete(pid));
  svcEx = await rawAll("svcExclusions");
  render();
}
async function svcSetFair(v) {
  const n = Math.max(1, Math.min(365, Math.round(+v) || 30));
  svcSet = { fairDays: n };
  await swrite(["svcSettings"], ([ss]) => ss.put({ id: "main", fairDays: n }));
  render();
}
const svcPersonLabel = (r) => {
  const p = people.find((x) => x.id === r.pid);
  return p
    ? esc(svcName(p))
    : `${esc(r.pname || "بدون اسم")} <small class="muted">(محذوف من جدول الأفراد)</small>`;
};
const svcSlotRows = (cell, rowCls = "") =>
  SVC_PLACES.map(([pl, pln], gi) =>
    SVC_PERIODS.map(
      ([per, pern], i) =>
        `<tr${rowCls ? ` class="${rowCls}${gi}"` : ""}>${i === 0 ? `<td rowspan="3" style="font-weight:700">${pln}</td>` : ""}<td>${pern}</td><td>${cell(svcKey(pl, per))}</td></tr>`,
    ).join(""),
  ).join("");
const svcSlotInputs = (slots, opts) =>
  SVC_PLACES.map(([pl, pln], gi) =>
    SVC_PERIODS.map(([per, pern], i) => {
      const k = svcKey(pl, per);
      return `<tr class="svcg${gi}">${i === 0 ? `<td rowspan="3" style="font-weight:700">${pln}</td>` : ""}<td>${pern}</td><td><select data-svcs="${k}" aria-label="${pln} - ${pern}" style="width:100%;max-width:420px">${opts(slots[k] || "")}</select></td></tr>`;
    }).join(""),
  ).join("");
function svcTodayUI() {
  const day = svcToday(),
    approved = svcRecords.filter((r) => r.date === day);
  if (approved.length && !svcEditing) {
    const map = new Map(
      approved.map((r) => [svcKey(r.place, r.period), r]),
    );
    return `<div class="bar svcbar"><b>توزيع اليوم: <bdi>${fmt(day)}</bdi></b><span class="stbadge">معتمد</span><span class="end"><button type="button" data-a="svcedit">✏️ تعديل التوزيع</button></span></div><p class="hint">تم اعتماد توزيع اليوم وحفظه في سجل الخدمات. يمكن تعديل التوزيع المعتمد وسيُحدَّث سجل اليوم نفسه دون إنشاء توزيع يومي مكرر.</p><table class="svctoday"><thead><tr><th>المكان</th><th>الفترة</th><th>الجندي</th></tr></thead><tbody>${svcSlotRows((k) => {
      const r = map.get(k);
      return r ? svcPersonLabel(r) : '<span class="muted">—</span>';
    }, "svcg")}</tbody></table>`;
  }
  const editing = !!approved.length;
  if (editing && (!svcDraft || svcDraft.date !== day)) {
    const slots0 = {};
    approved.forEach((r) => (slots0[svcKey(r.place, r.period)] = r.pid));
    svcDraft = { date: day, slots: slots0 };
  }
  if (!editing && (!svcDraft || svcDraft.date !== day)) {
    svcDraft = { date: day, slots: svcSuggest() };
    swrite(["svcDrafts"], ([dr]) => dr.put(svcDraft)).catch(() => {});
  }
  const slots = (svcDraft.slots = svcDraft.slots || {}),
    errs = svcCheck(slots, day),
    elig = svcEligible(day),
    eligSet = new Set(elig.map((p) => p.id)),
    fair = Math.max(1, Math.min(365, +svcSet.fairDays || 30)),
    opts = (cur) => {
      let h = `<option value="">— اختر جنديًا —</option>`;
      if (cur && !eligSet.has(cur)) {
        const p = people.find((x) => x.id === cur);
        let why = "غير مؤهل";
        if (!p) why = "محذوف من جدول الأفراد";
        else if (p.status !== "موجود") why = `الحالة: ${stName(p.status)}`;
        else if (svcIsExcluded(cur, day)) why = "مستثنى من الخدمات";
        h += `<option value="${esc(cur)}" selected>${esc(p ? svcName(p) : "جندي محذوف")} (${esc(why)})</option>`;
      }
      h += elig
        .map(
          (p) =>
            `<option value="${esc(p.id)}" ${p.id === cur ? "selected" : ""}>${esc(svcOptLabel(p))}</option>`,
        )
        .join("");
      return h;
    };
  if (editing)
    return `<div class="bar svcbar"><b>توزيع اليوم: <bdi>${fmt(day)}</bdi></b><span class="stbadge">قيد التعديل</span><span class="end"><button type="button" data-a="svccancel">إلغاء التعديل</button><button type="button" class="p" data-a="svcsaveedit" ${errs.length ? "disabled" : ""}>حفظ التعديلات</button></span></div>
<p class="hint">عدّل الجنود في الخانات التسع ثم اضغط «حفظ التعديلات». سيُستبدل سجل توزيع اليوم الحالي دون إنشاء توزيع يومي مكرر، ولن تتأثر سجلات الأيام السابقة.</p>
${errs.length ? `<div class="warn" role="alert">${errs.map((x) => `<div>• ${esc(x)}</div>`).join("")}</div>` : ""}
<table class="svctoday"><thead><tr><th>المكان</th><th>الفترة</th><th>الجندي</th></tr></thead><tbody>${svcSlotInputs(slots, opts)}</tbody></table>`;
  return `<div class="bar svcbar"><b>توزيع اليوم: <bdi>${fmt(day)}</bdi></b><span class="stbadge">غير معتمد</span><label>فترة احتساب العدالة (أيام)<input type="number" id="svcFair" min="1" max="365" value="${fair}" style="width:75px"></label><span class="end"><button type="button" data-a="svcre">🔄 إعادة اقتراح التوزيع</button><button type="button" class="p" data-a="svcapprove" ${errs.length ? "disabled" : ""}>اعتماد توزيع اليوم</button></span></div>
<p class="hint">المؤهلون: ${elig.length} من ${svcSoldiers().length} جندي. أولوية الاقتراح: من لم يخدم من قبل، ثم الأقل خدمات خلال فترة العدالة، ثم الأقل إجماليًا، ثم الأطول راحة. لا يُعتمد أي توزيع إلا بعد مراجعته والضغط على «اعتماد توزيع اليوم».</p>
${errs.length ? `<div class="warn" role="alert">${errs.map((x) => `<div>• ${esc(x)}</div>`).join("")}</div>` : ""}
<table class="svctoday"><thead><tr><th>المكان</th><th>الفترة</th><th>الجندي</th></tr></thead><tbody>${svcSlotInputs(slots, opts)}</tbody></table>`;
}
function svcExUI() {
  const day = svcToday(),
    list = [...svcEx].sort(
      (a, b) =>
        (svcExActive(b, day) ? 1 : 0) - (svcExActive(a, day) ? 1 : 0) ||
        (a.pname || "").localeCompare(b.pname || "", "ar"),
    );
  return `<div class="bar svcbar"><select id="sxP" class="pick" aria-label="الجندي"><option value="">— اختر جنديًا —</option>${svcSoldiers()
    .map(
      (p) =>
        `<option value="${esc(p.id)}">${esc(svcPickLabel(p))}</option>`,
    )
    .join("")}</select><input id="sxR" placeholder="سبب الاستثناء (اختياري)" style="min-width:180px"><select id="sxM" aria-label="مدة الاستثناء"><option value="perm">استثناء دائم</option><option value="date">حتى تاريخ</option></select><input type="date" id="sxD" disabled aria-label="حتى تاريخ"><button type="button" class="p" data-a="sxadd">إضافة استثناء</button></div>
<p class="hint">الاستثناء خاص بنظام الخدمات اليومية فقط، ولا يغيّر حالة الجندي أو بياناته الأساسية، ولا يحذف أي سجل خدمة سابق.</p>
<table><thead><tr><th>الجندي</th><th>السبب</th><th>مدة الاستثناء</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>${
    list
      .map((e) => {
        const p = people.find((x) => x.id === e.pid),
          pname = p
            ? svcName(p)
            : (e.pname || "بدون اسم") + " (محذوف من جدول الأفراد)";
        return `<tr><td>${esc(pname)}</td><td>${esc(e.reason) || "—"}</td><td>${e.until ? `حتى <bdi>${fmt(e.until)}</bdi>` : "دائم"}</td><td>${
          svcExActive(e, day)
            ? '<span class="stbadge">ساري</span>'
            : `<span class="muted">منتهي${e.until ? " في " + fmt(e.until) : ""}</span>`
        }</td><td><button type="button" data-a="sxdel" data-pid="${esc(e.pid)}">إلغاء الاستثناء</button></td></tr>`;
      })
      .join("") ||
    '<tr><td colspan="5">لا يوجد مستثنون من الخدمات</td></tr>'
  }</tbody></table>`;
}
function svcLogUI() {
  const allDays = [...new Set(svcRecords.map((r) => r.date))].sort().reverse(),
    pid = svcLogPid,
    person = pid ? people.find((p) => p.id === pid) : null,
    recs = pid ? svcRecords.filter((r) => r.pid === pid) : svcRecords,
    who = pid
      ? person
        ? svcName(person)
        : (recs[0]?.pname || "جندي")
      : "",
    scopedDays = pid
      ? [...new Set(recs.map((r) => r.date))].sort().reverse()
      : allDays,
    days = svcLogDay ? scopedDays.filter((d) => d === svcLogDay) : scopedDays,
    byDay = new Map();
  recs.forEach((r) => {
    if (!byDay.has(r.date)) byDay.set(r.date, new Map());
    byDay.get(r.date).set(svcKey(r.place, r.period), r);
  });
  return `<div class="bar svcbar"><label>عرض يوم محدد<input type="date" id="svcLogDay" value="${esc(svcLogDay)}"></label>${svcLogDay || pid ? '<button type="button" data-a="svclogall">عرض كل السجلات</button>' : ""}<span class="hint">${pid ? `سجل الجندي: ${esc(who)}` : `الأيام المعتمدة: ${allDays.length}`}</span></div>` +
    (pid
      ? `<p class="hint">يُعرض سجل خدمة «${esc(who)}»${svcLogDay ? ` في يوم <bdi>${fmt(svcLogDay)}</bdi>` : ""} فقط.</p>`
      : "") +
    (days.length
      ? days
          .map((d) => {
            const m = byDay.get(d);
            if (pid) {
              const rows = svcSlotKeys
                .map(([k]) => m.get(k))
                .filter(Boolean)
                .map((r) => {
                  const gi = SVC_PLACES.findIndex((x) => x[0] === r.place);
                  return `<tr class="svcg${gi}"><td>${esc(svcPlaceName(r.place))}</td><td>${esc(svcPeriodName(r.period))}</td><td>${svcPersonLabel(r)}</td></tr>`;
                })
                .join("");
              return `<h3><bdi>${fmt(d)}</bdi></h3><table class="svclog"><thead><tr><th>المكان</th><th>الفترة</th><th>الجندي</th></tr></thead><tbody>${rows}</tbody></table>`;
            }
            return `<h3><bdi>${fmt(d)}</bdi></h3><table class="svclog"><thead><tr><th>المكان</th><th>الفترة</th><th>الجندي</th></tr></thead><tbody>${svcSlotRows((k) => {
              const r = m.get(k);
              return r ? svcPersonLabel(r) : '<span class="muted">—</span>';
            }, "svcg")}</tbody></table>`;
          })
          .join("")
      : `<p class="hint">${pid ? `لا يوجد سجل خدمة لـ«${esc(who)}»${svcLogDay ? ` في يوم <bdi>${fmt(svcLogDay)}</bdi>` : ""}` : allDays.length ? "لا يوجد توزيع معتمد في هذا اليوم" : "لا توجد توزيعات معتمدة بعد"}</p>`);
}
function svcAnRange() {
  const day = svcToday();
  if (svcAn === "all") return { from: "", to: "", label: "كل الفترات" };
  if (svcAn === "custom") {
    const from = svcAnFrom || isoAdd(day, -29),
      to = svcAnTo || day;
    return { from, to, label: `من ${fmt(from)} إلى ${fmt(to)}` };
  }
  const n = Math.max(1, +svcAn || 30);
  return { from: isoAdd(day, -(n - 1)), to: day, label: `آخر ${n} يومًا` };
}
function svcAnCalc() {
  const { rows, fair } = svcStats(),
    range = svcAnRange(),
    per = rows.map((r) => ({
      ...r,
      cnt: r.dates.filter(
        (d) => (!range.from || d >= range.from) && (!range.to || d <= range.to),
      ).length,
    })),
    sum = per.reduce((a, r) => a + r.cnt, 0),
    n = per.length;
  return { fair, range, per, sum, n };
}
function svcAnRows(per, sum, n) {
  const q = svcAnQ
      .trim()
      .toLowerCase()
      .replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c)),
    qd = q.replace(/[-.]/g, "/"),
    list = q
      ? per.filter(
          (r) =>
            (r.p.name || "").toLowerCase().includes(q) ||
            (r.last &&
              (r.last.includes(q) ||
                r.last.replace(/-/g, "/").includes(qd) ||
                fmt(r.last).includes(qd))),
        )
      : per;
  return (
    list
      .map((r) => {
        const stt = st(r.p.status),
          avgOther = n > 1 ? (sum - r.cnt) / (n - 1) : null,
          diff = avgOther == null ? null : r.cnt - avgOther;
        return `<tr><td>${r.rank || "—"}</td><td>${esc(svcName(r.p))}</td><td><span class="stbadge"${stt.color ? ` style="border-inline-start:8px solid ${esc(stt.color)}"` : ""}>${esc(stt.name)}</span>${r.excluded ? ' <span class="stbadge">مستثنى</span>' : ""}</td><td>${r.last ? `<button type="button" class="lnk" data-a="svcanlog" data-pid="${esc(r.p.id)}" data-date="${esc(r.last)}" title="عرض سجل خدماته في هذا اليوم"><bdi>${fmt(r.last)}</bdi></button>` : '<span class="muted">لم يخدم</span>'}</td><td>${r.rest == null ? "—" : r.rest}</td><td>${r.last30}</td><td>${r.cnt}</td><td>${r.total}</td><td>${diff == null ? "—" : `${diff > 0 ? "+" : ""}${diff.toFixed(1)}`}</td></tr>`;
      })
      .join("") ||
    `<tr><td colspan="9">${q && per.length ? "لا توجد نتائج مطابقة" : "لا يوجد جنود في جدول الجنود"}</td></tr>`
  );
}
function svcAnUI() {
  const { fair, range, per, sum, n } = svcAnCalc(),
    opts = [
      ["7", "آخر 7 أيام"],
      ["30", "آخر 30 يومًا"],
      ["90", "آخر 90 يومًا"],
      ["all", "كل الفترات"],
      ["custom", "فترة مخصصة"],
    ]
      .map(
        ([v, t]) =>
          `<option value="${v}" ${svcAn === v ? "selected" : ""}>${t}</option>`,
      )
      .join("");
  return `<div class="bar svcanbar"><label>بحث بالاسم أو التاريخ<input type="search" id="svcAnQ" placeholder="مثال: اسم الفرد أو 24/12/2026" value="${esc(svcAnQ)}" autocomplete="off" aria-label="بحث بالاسم أو تاريخ آخر خدمة"></label><label>فترة التحليلات<select id="svcPer">${opts}</select></label>${
    svcAn === "custom"
      ? `<label>من<input type="date" id="svcFrom" value="${esc(svcAnFrom || isoAdd(svcToday(), -29))}"></label><label>إلى<input type="date" id="svcTo" value="${esc(svcAnTo || svcToday())}"></label>`
      : ""
  }<span class="hint">فترة احتساب العدالة الحالية: ${fair} يومًا</span></div>
<p class="hint">«خدمات الفترة» تحسب الخدمات المعتمدة داخل النطاق المحدد (${esc(range.label)}). «آخر 30 يومًا» ثابت دائمًا. «الفرق» يقارن خدمات الجندي بمتوسط خدمات باقي الجنود خلال الفترة المحددة. ترتيب الأولوية يُحسب للجنود المؤهلين فقط.</p>
<table><thead><tr><th>الترتيب</th><th>الجندي</th><th>الحالة</th><th>آخر خدمة</th><th>أيام الراحة</th><th>آخر 30 يومًا</th><th>خدمات الفترة</th><th>الإجمالي</th><th>الفرق عن متوسط الباقين</th></tr></thead><tbody id="svcanBody">${svcAnRows(per, sum, n)}</tbody></table>`;
}
function servicesPage() {
  const day = svcToday(),
    exN = svcEx.filter((e) => svcExActive(e, day)).length,
    tabs = [
      ["today", "توزيع اليوم"],
      ["ex", `المستثنون من الخدمات (${exN})`],
      ["log", "سجل الخدمات"],
      ["an", "التحليلات"],
    ];
  return (
    `<h1>الخدمات اليومية</h1><div class="tabs">${tabs.map(([k, v]) => `<button type="button" data-a="svctab" data-k="${k}" class="${svcTab === k ? "on" : ""}">${v}</button>`).join("")}</div>` +
    (svcTab === "today"
      ? svcTodayUI()
      : svcTab === "ex"
        ? svcExUI()
        : svcTab === "log"
          ? svcLogUI()
          : svcAnUI())
  );
}
function peoplePage() {
  const tabs = [
    ["s", CATS.s],
    ["n", CATS.n],
    ["o", CATS.o],
    ["loc", "الأماكن الخارجية"],
  ];
  return (
    `<div class="tabs">${tabs.map(([k, v]) => `<button type="button" data-ptab="${k}" class="${k === view ? "on" : ""}">${v}</button>`).join("")}</div>` +
    (view === "d"
      ? `<p class="hint">عرض موحد لكل الفئات مطابق للفلتر المحدد. <button type="button" data-ptab="${pcat}">العودة إلى ${CATS[pcat]}</button></p>` +
        pm()
      : view === "loc"
        ? locations()
        : table())
  );
}
function alertListPage() {
  const it = alertItems(),
    hid = hiddenItems();
  if (alertTab === "hidden")
    return hid.length
      ? `<div class="bar"><button type="button" data-a="unhide">إعادة إظهار الكل</button></div>` +
          hid
            .map(
              (i) =>
                `<div class="itw"><div class="it hid">${atxt(i)}</div><button class="up" data-a="arestore" data-k="${esc(i.key)}" title="إظهار التنبيه" aria-label="إظهار التنبيه">${EYE}</button></div>`,
            )
            .join("")
      : '<p class="empty">لا توجد تنبيهات مخفية</p>';
  const un = it.filter((i) => !readKeys.has(i.key)).length;
  return (
    `<div class="bar"><button type="button" data-a="readall" ${un ? "" : "disabled"}>تعليم الكل كمقروء</button><span class="hint">اضغط على التنبيه لفتح تفاصيل الفرد المرتبط به.</span></div>` +
    (it.length
      ? it
          .map(
            (i) =>
              `<div class="itw"><button type="button" class="it ${readKeys.has(i.key) ? "" : "unread"} ${i.bad ? "bad" : ""}" data-a="aopen" data-id="${i.id}" data-k="${esc(i.key)}">${atxt(i)}</button><button class="up" data-a="open" data-id="${i.id}">${i.act}</button><button class="up" data-a="adismiss" data-k="${esc(i.key)}" title="إخفاء التنبيه دون حذف أي بيانات">إخفاء</button></div>`,
          )
          .join("")
      : '<p class="empty">لا توجد تنبيهات حالياً</p>')
  );
}
function notificationsPage() {
  return `<h1>الإشعارات</h1><div class="tabs"><button type="button" data-atab="active" class="${alertTab === "active" ? "on" : ""}">التنبيهات النشطة <span class="tabcount" id="ac-active">${alertItems().length}</span></button><button type="button" data-atab="hidden" class="${alertTab === "hidden" ? "on" : ""}">التنبيهات المخفية <span class="tabcount" id="ac-hidden">${hiddenItems().length}</span></button></div><div id="npage" class="npage">${alertListPage()}</div>`;
}
function backupPage() {
  return `<h1>النسخ الاحتياطي والاستعادة</h1><div id="abBox">${abUI()}</div><hr class="sep">${backupUI()}<hr class="sep"><h2>النسخ المحلية (آخر 30 نسخة)</h2><p class="hint">النسخ المحلية مساعدة وسريعة، لكنها مخزّنة داخل متصفح هذا الجهاز ولا تُغني عن التصدير الخارجي.</p><div class="bar"><button type="button" data-a="bktoggle" aria-expanded="${bkOpen}">${bkOpen ? "▲ إخفاء قائمة النسخ المحلية" : "▼ عرض قائمة النسخ المحلية"} (${bklist.length})</button><button type="button" data-a="bkrefresh">🔄 تحديث قائمة النسخ</button><button type="button" data-a="bknow">إنشاء نسخة محلية الآن</button></div>${bkOpen ? bkTableUI() : ""}`;
}
function render() {
  applyUI();
  const sec = ["s", "n", "o", "loc", "d"].includes(view) ? "people" : view;
  $("nav").innerHTML = Object.entries({
    dash: "لوحة التحكم",
    people: "إدارة الأفراد",
    svc: "الخدمات اليومية",
    alerts: "الإشعارات",
    log: "سجل التحركات",
    backup: "النسخ الاحتياطي والاستعادة",
    set: "الإعدادات",
  })
    .map(
      ([k, v]) =>
        `<button type="button" data-v="${k}" class="${k === sec ? "on" : ""}">${v}</button>`,
    )
    .join("");
  let html;
  if (view === "dash")
    html = backupBanner() + report() + (uiPref().showDuty ? duty() : "");
  else if (["s", "n", "o", "loc", "d"].includes(view)) html = peoplePage();
  else if (view === "svc") html = servicesPage();
  else if (view === "alerts") html = notificationsPage();
  else if (view === "backup") html = backupPage();
  else if (view === "set") html = settings();
  else if (view === "log") html = history();
  else html = table();
  $("main").innerHTML = html;
  $("main").className = "v-" + view;
  document.body.dataset.v = view;
  applyPrint();
  if (CATS[view]) filter();
  else if (view === "d") dfilter();
  alerts();
}
async function bulkStatus() {
  const to = $("#bst").value,
    ids = [...sel];
  if (ids.length < 2 || !to) return;
  if (st(to).type === "leave") return openBulkLeave(to);
  if (!confirm(`تغيير حالة ${ids.length} من الأفراد إلى «${st(to).name}»؟`))
    return;
  const list = people.filter((p) => ids.includes(p.id) && p.status !== to);
  await write((s, _, h) => {
    list.forEach((p) => {
      const n = { ...p, status: to };
      back(p, n);
      s.put(n);
      logP(h, p, n);
    });
    bulkLog(h, "تغيير حالة جماعي", list.length, st(to).name);
  });
  sel.clear();
  await refresh();
}
async function saveBulkLeave() {
  if (saving) return;
  const f = $("#bf");
  if (!f) return;
  const ids = [...bulkLeaveIds],
    to = bulkLeaveTo,
    d = Object.fromEntries(new FormData(f)),
    fromText = (d.from || "").trim(),
    toText = (d.to || "").trim(),
    err = (m) => {
      const e = f.querySelector(".err");
      if (e) e.textContent = m;
    };
  if (!ids.length || !to) return err("لم يتم تحديد أفراد");
  if (!fromText || !toText)
    return err("يجب إدخال تاريخ «من» وتاريخ «إلى»");
  const list = people.filter((p) => ids.includes(p.id));
  if (!list.length) return err("الأفراد المحددون غير موجودين");
  const r = leaveRange(fromText, toText, {});
  if (r.err) return err(r.err);
  const rows = list.map((p) => [p, r.fr, r.to]);
  saving = true;
  f.querySelectorAll("button[type=submit]").forEach((b) => (b.disabled = true));
  try {
    await write((s, _, h) => {
      rows.forEach(([p, fr, tu]) => {
        const n = { ...p, status: to, from: fr, to: tu };
        back(p, n);
        s.put(n);
        logP(h, p, n);
      });
      bulkLog(h, "تغيير حالة جماعي", rows.length, st(to).name);
    });
    sel.clear();
    bulkLeaveIds = [];
    bulkLeaveTo = "";
    formDirty = false;
    $("dialog").close();
    await refresh();
    hist = await all("history");
  } catch (e) {
    saving = false;
    f.querySelectorAll("button[type=submit]").forEach((b) => (b.disabled = false));
    return err("تعذر الحفظ: " + e.message);
  }
  saving = false;
}
async function remove(ids) {
  if (!ids.length || !confirm(`حذف ${ids.length} من الأفراد؟`)) return;
  await write((s, _, h) => {
    ids.forEach((i) => {
      const p = people.find((x) => x.id === i);
      s.delete(i);
      if (p)
        log(
          h,
          p,
          "حذف فرد",
          `${CATS[p.cat]}${p.rank ? " / " + p.rank : ""}`,
          "",
        );
    });
    bulkLog(h, "حذف جماعي", ids.length);
  });
  ids.forEach((i) => sel.delete(i));
  await refresh();
}
async function moveMany(ids, target, before) {
  const list = groupByStatus(people.filter((p) => p.cat === view)),
    set = new Set(ids),
    items = list.filter((p) => set.has(p.id)),
    tgt = list.find((p) => p.id === target);
  if (!items.length || !tgt || items.some((p) => p.status !== tgt.status))
    return false;
  const rest = list.filter((p) => !set.has(p.id)),
    ti = rest.indexOf(tgt);
  if (ti < 0) return false;
  let at;
  if (before === true) at = ti;
  else if (before === false) at = ti + 1;
  else {
    const last = Math.max(...items.map((p) => list.indexOf(p)));
    at = ti + (last < list.indexOf(tgt) ? 1 : 0);
  }
  rest.splice(at, 0, ...items);
  if (rest.every((p, i) => p === list[i])) return false;
  const orders = list.map((p) => p.order);
  await write((s) => rest.forEach((p, i) => s.put({ ...p, order: orders[i] })));
  await refresh();
  return true;
}
async function move(from, to) {
  return moveMany([from], to);
}
function detail(p) {
  openDetails(p.id);
}

/* ===== بحث بالاسم داخل قوائم اختيار الجندي في الخدمات اليومية ===== */
let spickSel = null,
  spickEl = null,
  spickAct = -1;
const SPICK_SEL = "select[data-svcs], #sxP";
function spickClose() {
  if (spickEl) spickEl.remove();
  spickEl = null;
  spickSel = null;
  spickAct = -1;
}
function spickRender(q) {
  if (!spickEl || !spickSel) return;
  const list = spickEl.querySelector(".spick-list"),
    nq = (q || "").trim().toLowerCase(),
    shown = [...spickSel.options].filter(
      (o) => !nq || o.textContent.toLowerCase().includes(nq),
    );
  spickAct = shown.length ? 0 : -1;
  list.innerHTML = "";
  shown.forEach((o, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className =
      "spick-it" +
      (o.value === spickSel.value ? " on" : "") +
      (i === spickAct ? " act" : "");
    b.dataset.v = o.value;
    b.textContent = o.textContent.trim();
    list.appendChild(b);
  });
  if (!shown.length) {
    const d = document.createElement("div");
    d.className = "spick-empty";
    d.textContent = "لا توجد نتائج مطابقة";
    list.appendChild(d);
  }
}
function spickMark() {
  if (!spickEl) return;
  const its = [...spickEl.querySelectorAll(".spick-it")];
  its.forEach((b, i) => b.classList.toggle("act", i === spickAct));
  its[spickAct]?.scrollIntoView({ block: "nearest" });
}
function spickOpen(sel, initial) {
  spickClose();
  const r = sel.getBoundingClientRect();
  if (!r.width && !r.height) return;
  spickSel = sel;
  sel.setAttribute("aria-expanded", "true");
  const box = document.createElement("div");
  box.className = "spick";
  const w = Math.min(Math.max(r.width, 240), innerWidth - 8);
  box.style.width = w + "px";
  box.style.left = Math.max(4, Math.min(r.left, innerWidth - w - 4)) + "px";
  const need = 50 + Math.min(240, Math.max(1, sel.options.length) * 31);
  if (innerHeight - r.bottom < need && r.top > innerHeight - r.bottom)
    box.style.bottom = innerHeight - r.top + 2 + "px";
  else box.style.top = r.bottom + 2 + "px";
  box.innerHTML =
    '<input type="search" class="spick-q" placeholder="اكتب اسم الجندي للبحث…" autocomplete="off" aria-label="بحث بالاسم">';
  const list = document.createElement("div");
  list.className = "spick-list";
  list.setAttribute("role", "listbox");
  box.appendChild(list);
  document.body.appendChild(box);
  spickEl = box;
  const inp = box.querySelector(".spick-q");
  if (initial) inp.value = initial;
  spickRender(inp.value);
  const stop = (e) => e.stopPropagation();
  box.addEventListener("mousedown", stop);
  box.addEventListener("click", (e) => {
    e.stopPropagation();
    const b = e.target.closest(".spick-it");
    if (b) spickChoose(b.dataset.v);
  });
  inp.addEventListener("input", () => spickRender(inp.value));
  inp.addEventListener("keydown", (e) => {
    const its = spickEl ? [...spickEl.querySelectorAll(".spick-it")] : [];
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (its.length) {
        spickAct = (spickAct + 1) % its.length;
        spickMark();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (its.length) {
        spickAct = (spickAct - 1 + its.length) % its.length;
        spickMark();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (its[spickAct]) spickChoose(its[spickAct].dataset.v);
    } else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
      }
      const s = spickSel;
      spickClose();
      if (e.key === "Escape") s?.focus();
    }
  });
  inp.focus();
}
function spickChoose(v) {
  const s = spickSel;
  spickClose();
  if (!s) return;
  s.value = v;
  s.dispatchEvent(new Event("input", { bubbles: true }));
  s.dispatchEvent(new Event("change", { bubbles: true }));
}
document.addEventListener("mousedown", (e) => {
  const s = e.target.closest?.(SPICK_SEL);
  if (s) {
    e.preventDefault();
    if (spickSel === s) spickClose();
    else spickOpen(s);
    return;
  }
  if (spickEl && !e.target.closest?.(".spick")) spickClose();
});
document.addEventListener("keydown", (e) => {
  if (e.target.closest?.(".spick")) return;
  const s = e.target.closest?.(SPICK_SEL);
  if (!s) return;
  if (
    e.key === "Enter" ||
    e.key === " " ||
    e.key === "ArrowDown" ||
    e.key === "ArrowUp" ||
    (e.key.length === 1 && e.key !== "Tab")
  ) {
    e.preventDefault();
    spickOpen(s, e.key.length === 1 && e.key !== " " ? e.key : "");
  }
});
window.addEventListener(
  "scroll",
  (e) => {
    if (!spickEl) return;
    if (e.target instanceof Element && e.target.closest(".spick")) return;
    spickClose();
  },
  true,
);
window.addEventListener("resize", () => spickClose());
document.addEventListener("click", (e) => {
  const raw = e.target,
    t =
      raw.closest?.(
        "[data-a],button[data-v],[data-ptab],[data-atab],[data-setab],[data-sort]",
      ) || raw,
    d = t.dataset,
    a = d.a;
  if (d.v) {
    view = d.v === "people" ? pcat : d.v;
    if (view === "svc") svcTab = "today";
    q = fs = hq = ht = hp = "";
    sort = null;
    sel.clear();
    render();
  } else if (d.ptab) {
    view = d.ptab;
    if (["s", "n", "o"].includes(view)) pcat = view;
    q = fs = "";
    sort = null;
    sel.clear();
    render();
  } else if (d.atab) {
    alertTab = d.atab;
    render();
  } else if (d.setab) {
    setTab = d.setab;
    render();
  } else if (a === "gocount") goCount(d.cat, d.st);
  else if (a === "print") {
    if (["s", "n", "o", "loc"].includes(view)) openEditor("people");
    else doPrint();
  }
  else if (a === "close") tryClose();
  else if (t.dataset.sort) {
    const k = t.dataset.sort;
    sort = sort?.k !== k ? { k, d: 1 } : sort.d > 0 ? { k, d: -1 } : null;
    render();
  } else if (a === "add")
    openEdit(
      {
        id: crypto.randomUUID(),
        cat: view,
        status: "موجود",
        order: Math.max(0, ...people.map((p) => p.order)) + 1,
      },
      true,
    );
  else if (a === "edit") openDetails(d.id);
  else if (a === "editform") {
    const p = people.find((x) => x.id === d.id) || cur;
    openEdit(p, false);
  } else if (a === "statusform") {
    const p = people.find((x) => x.id === d.id) || cur;
    openStatusForm(p);
  } else if (a === "plog") {
    const p = people.find((x) => x.id === d.id) || cur;
    openPersonLog(p);
  } else if (a === "backdet") openDetails(d.id);
  else if (a === "cancelform") tryClose();
  else if (a === "clearform") clearForm();
  else if (a === "del") remove([d.id]);
  else if (a === "bulk") remove([...sel]);
  else if (a === "clear") {
    clearLog();
  } else if (a === "delf") {
    if (confirm("حذف الحقل؟")) t.parentElement.remove();
  } else if (a === "sst") saveStatus(t.parentElement);
  else if (a === "dst") delStatus(t.parentElement.dataset.st);
  else if (a === "move") {
    e.preventDefault();
    reassign(d.id);
  } else if (a === "nocol") {
    t.parentElement.dataset.none = 1;
  } else if (a === "assign") {
    const i = t.parentElement.querySelector("[data-asel]"),
      v = assignMap[d.id]?.[i.value.trim()];
    if (!v) return alert("اختر اسم فرد من القائمة");
    inline(v, "status", { value: d.id });
  } else if (a === "allalerts") {
    $("#dd").hidden = true;
    view = "alerts";
    render();
  } else if (a === "aopen") {
    if (d.k) markRead([d.k]);
    $("#dd").hidden = true;
    openDetails(d.id);
  } else if (a === "open") {
    $("#dd").hidden = true;
    openDetails(d.id);
  } else if (a === "bstatus") bulkStatus();
  else if (a === "svctab") {
    svcTab = d.k;
    render();
  } else if (a === "svcre") svcRegen();
  else if (a === "svcapprove") svcApprove();
  else if (a === "svcedit") svcEditStart();
  else if (a === "svccancel") svcCancelEdit();
  else if (a === "svcsaveedit") svcSaveEdit();
  else if (a === "svcanlog") {
    svcTab = "log";
    svcLogDay = d.date || "";
    svcLogPid = d.pid || "";
    render();
  } else if (a === "sxadd") svcAddEx();
  else if (a === "sxdel") svcDelEx(d.pid);
  else if (a === "svclogall") {
    svcLogDay = "";
    svcLogPid = "";
    render();
  } else if (a === "cust") {
    $("#f").innerHTML = custUI(d.tb || view);
    $("dialog").showModal();
  } else if (a === "rcust") {
    $("#f").innerHTML = rcustUI();
    $("dialog").showModal();
  } else if (["cadd", "creset", "cup", "cdown", "cdel"].includes(a))
    colAction(a, t);
  else if (a === "addp")
    openEdit(
      {
        id: crypto.randomUUID(),
        cat: $("#nc").value,
        status: "موجود",
        order: Math.max(0, ...people.map((p) => p.order)) + 1,
      },
      true,
    );
  else if (a === "rrows") {
    $("#f").innerHTML = rowsUI();
    $("dialog").showModal();
  } else if (a === "rup" || a === "rdown")
    moveRow(t.closest("[data-row]").dataset.row, a === "rup" ? -1 : 1);
  else if (a === "dclr") setDuty(+d.i, "");
  else if (a === "dadd") {
    const v =
      dutyMap[d.i]?.[t.parentElement.querySelector("[data-dsel]").value.trim()];
    if (!v) return alert("اختر اسم فرد من القائمة");
    setDuty(+d.i, v);
  } else if (a === "edsave") edSave();
  else if (a === "edreset") edReset();
  else if (a === "edpdf") edPrint(true);
  else if (a === "edprev") edGoPage(-1);
  else if (a === "ednext") edGoPage(1);
  else if (a === "edmove") edMoveText(d.dir);
  else if (a === "edtextreset") {
    if (edDraft && edSelInfo) {
      delete edDraft.texts[edSelInfo().sp.id];
      edRenderPages();
      edRefreshSide();
      edStatusMsg("تمت استعادة هذا العنصر");
    }
  } else if (a === "edimgdel") edImgDel(d.k);
  else if (a === "edimgreset") edImgReset(d.k);
  else if (a === "edwmreset") edWmReset();
  else if (a === "pview") openEditor();
  else if (a === "pvprint") {
    if (edDraft) edPrint(false);
    else {
      $("dialog").close();
      view = "dash";
      render();
      setTimeout(doPrint, 50);
    }
  } else if (a === "pdel") {
    if (confirm("حذف الصورة؟"))
      setPrint(t.closest("[data-pk]").dataset.pk, { img: "", on: false });
  } else if (a === "bkexport") doExport();
  else if (a === "abpick") abPick();
  else if (a === "abtest") abTest();
  else if (a === "abgrant") abGrant();
  else if (a === "abnow") abNow();
  else if (a === "bktoggle") {
    bkOpen = !bkOpen;
    render();
  } else if (a === "bkrefresh") {
    reloadBklist().then(() => {
      render();
      if (!bklist.length) alert("لا توجد نسخ محلية");
    });
  } else if (a === "bkdel") delBackup(+d.id);
  else if (a === "bknow") {
    if (bkBusy) return alert("عملية أخرى قيد التنفيذ، انتظر قليلًا");
    bkBusy = true;
    createBackup("manual")
      .then(() => sysLog("نسخة احتياطية", "نسخة محلية يدوية"))
      .then(refresh)
      .catch((e) => alert("تعذّر إنشاء النسخة: " + (e?.message || e)))
      .finally(() => {
        bkBusy = false;
        alert("تم إنشاء نسخة محلية");
      });
  } else if (a === "bklist") {
    $("#f").innerHTML = bkListUI();
    $("dialog").className = "wide";
    $("dialog").showModal();
  } else if (a === "bkrestore") {
    $("dialog").close();
    restoreId(+d.id);
  } else if (a === "bkdl") {
    const id = +d.id;
    db.transaction("bkdata").objectStore("bkdata").get(id).onsuccess = (e) => {
      const t = bklist.find((b) => b.id === id);
      if (e.target.result)
        saveJSON(
          `strength-backup-${stamp(t.time)}.json`,
          JSON.stringify({
            app: "strength-personnel",
            version: 1,
            created: new Date(t.time).toISOString(),
            stores: e.target.result.data,
          }),
        );
    };
  } else if (a === "adismiss") {
    dismissed.add(d.k);
    write((a, b, c, m) =>
      m.put({ id: "dismissed", keys: [...dismissed] }),
    ).then(alerts);
  } else if (a === "unhide") {
    dismissed = new Set();
    write((a, b, c, m) => m.put({ id: "dismissed", keys: [] })).then(alerts);
  } else if (a === "hview") {
    showHidden = !showHidden;
    alerts();
  } else if (a === "arestore") {
    dismissed.delete(d.k);
    write((a, b, c, m) =>
      m.put({ id: "dismissed", keys: [...dismissed] }),
    ).then(alerts);
  } else if (a === "bell") {
    showHidden = false;
    $("#dd").hidden = !$("#dd").hidden;
    alerts();
  } else if (a === "readall") markRead(alertItems().map((i) => i.key));
  else if (d.k) markRead([d.k]);
  if (!t.closest("#bell")) $("#dd").hidden = true;
});
$("dialog").addEventListener("close", () => {
  const wasBulkLeave = curMode === "bulkleave" || !!$("#bf");
  const wasEditor = curMode === "editor" || !!$("#f .ed-wrap");
  const wasEdPrinting = document.body.classList.contains("ed-printing");
  $("dialog").className = "";
  formDirty = false;
  curMode = "";
  saving = false;
  bulkLeaveIds = [];
  bulkLeaveTo = "";
  if (wasBulkLeave) $("#f").innerHTML = "";
  if (wasEditor) {
    edDraft = null;
    edDoc = "dash";
    edSelText = "title";
    edSelImg = "";
    edPage = 0;
    edDrag = null;
    if (wasEdPrinting) {
      document.body.classList.remove("ed-printing");
      const c = pageCfg(),
        s = $("#pgstyle");
      if (s) s.textContent = `@page{size:${c.size} ${c.orient};margin:12mm}`;
    }
    const ep = $("#eprint");
    if (ep) ep.innerHTML = "";
    $("#f").innerHTML = "";
  }
});
$("dialog").addEventListener("cancel", (e) => {
  if ($("#pf") && formDirty) {
    e.preventDefault();
    if (confirm("توجد تغييرات غير محفوظة. هل تريد الإغلاق دون حفظ؟")) {
      $("dialog").close();
    }
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") $("#dd").hidden = true;
});
document.addEventListener("submit", (e) => {
  if (e.target.id === "pf") {
    e.preventDefault();
    save(e.submitter?.value === "new" ? "new" : "save");
  } else if (e.target.id === "sf") {
    e.preventDefault();
    saveQuick();
  } else if (e.target.id === "bf") {
    e.preventDefault();
    saveBulkLeave();
  }
});
document.addEventListener("input", (e) => {
  if (edControl(e.target)) return;
  if (e.target.closest?.("#pf")) formDirty = true;
  if (e.target.classList?.contains("cl")) {
    const r = e.target.parentElement;
    delete r.dataset.none;
    r.dataset.t = 1;
  }
  if (e.target.id === "hq") {
    hq = e.target.value;
    $("#hb").innerHTML = hrows();
  }
  if (e.target.id === "svcAnQ") {
    svcAnQ = e.target.value;
    const b = $("#svcanBody");
    if (b) {
      const { per, sum, n } = svcAnCalc();
      b.innerHTML = svcAnRows(per, sum, n);
    }
  }
  if (e.target.id === "ht") {
    ht = e.target.value;
    $("#hb").innerHTML = hrows();
  }
  if (e.target.id === "hp") {
    hp = e.target.value;
    $("#hb").innerHTML = hrows();
  }
  if (e.target.id === "dq") {
    dq = e.target.value;
    dfilter();
  }
  if (e.target.id === "q") {
    q = e.target.value.trim();
    filter();
  }
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (edControl(t)) return;
  if (t.closest?.("#pf")) formDirty = true;
  if (t.id === "fs") {
    fs = t.value;
    filter();
  }
  if (t.id === "bst" && st(t.value).type === "leave" && sel.size >= 2)
    openBulkLeave(t.value);
  if (t.id === "ht") {
    ht = t.value;
    $("#hb").innerHTML = hrows();
  }
  if (t.id === "hp") {
    hp = t.value;
    $("#hb").innerHTML = hrows();
  }
  if (t.id === "bkfile" && t.files[0]) {
    importFile(t.files[0]);
    t.value = "";
  }
  if (t.dataset.ab === "enabled") abToggle(t.checked);
  if (t.dataset.nf) {
    const k = t.dataset.nf;
    prefs.notif = {
      ...(prefs.notif || {}),
      [k]:
        t.type === "checkbox"
          ? t.checked
          : Math.max(+t.min, Math.min(+t.max, +t.value || +t.min)),
    };
    savePrefs().then(render);
  }
  if (t.dataset.pp) {
    const k = t.dataset.pp,
      pg = pageCfg();
    pg[k] =
      k === "wmOpacity"
        ? Math.min(0.4, Math.max(0.05, +t.value || 0.12))
        : t.value;
    prefs.page = pg;
    savePrefs().then(() => {
      applyPrint();
      render();
    });
  }
  if (t.dataset.ui) {
    const k = t.dataset.ui,
      u = uiPref();
    u[k] =
      t.type === "checkbox"
        ? k === "density"
          ? t.checked
            ? "compact"
            : "normal"
          : t.checked
        : t.value;
    prefs.ui = u;
    savePrefs().then(() => {
      applyUI();
      render();
    });
  }
  if (t.dataset.pf) {
    const k = t.closest("[data-pk]").dataset.pk,
      f = t.dataset.pf;
    if (f === "file") {
      if (t.files[0])
        readImg(t.files[0]).then(
          (u) => setPrint(k, { img: u, on: true }),
          (m) => {
            alert(m);
            t.value = "";
          },
        );
    } else
      setPrint(k, {
        [f]:
          f === "on" || f === "bold"
            ? t.checked
            : f === "w"
              ? Math.min(150, Math.max(5, +t.value || printOf(k).w))
              : f === "size"
                ? Math.min(30, Math.max(8, +t.value || printOf(k).size))
                : t.value,
      });
  }
  if (t.dataset.dsel !== undefined) {
    const v = dutyMap[t.dataset.dsel]?.[t.value.trim()];
    if (v) setDuty(+t.dataset.dsel, v);
  }
  if (t.id === "dcat") {
    dcat = t.value;
    dfilter();
  }
  if (t.id === "dst") {
    dst = t.value;
    dfilter();
  }
  if (t.dataset.a === "cvis") colAction("cvis", t);
  if (t.dataset.a === "rvis") {
    const h = new Set(prefs.report.hidden || []);
    t.checked ? h.delete(t.dataset.k) : h.add(t.dataset.k);
    prefs.report.hidden = [...h];
    savePrefs().then(() => {
      render();
      $("#f").innerHTML = rcustUI();
    });
  }
  if (t.classList.contains("cn2")) {
    const c = $("#cu").dataset.c,
      id = t.closest("[data-k]").dataset.k.slice(3),
      v = t.value.trim();
    if (
      !v ||
      cols(c, true).some((x) => x !== "cf:" + id && label(x, c) === v)
    ) {
      alert(v ? "الاسم مستخدم" : "أدخل الاسم");
      t.value = label("cf:" + id, c);
      return;
    }
    pref(c, (x) => {
      x.custom.find((d) => d.id === id).name = v;
    });
  }
  if (t.name === "status") {
    if (t.closest("#sf")) toggleQuick();
    else toggle();
  }
  if (t.dataset.ist) inline(t.dataset.ist, "status", t);
  if (t.dataset.lv) inline(t.dataset.id, t.dataset.lv, t);
  if (t.id === "all") {
    sel = new Set(t.checked ? shown().map((p) => p.id) : []);
    filter();
  }
  if (t.dataset.s) {
    t.checked ? sel.add(t.dataset.s) : sel.delete(t.dataset.s);
    marks();
  }
  if (t.dataset.svcs) {
    const day = svcToday();
    if (!svcDraft || svcDraft.date !== day)
      svcDraft = { date: day, slots: {} };
    const slots = (svcDraft.slots = svcDraft.slots || {});
    if (t.value) slots[t.dataset.svcs] = t.value;
    else delete slots[t.dataset.svcs];
    swrite(["svcDrafts"], ([dr]) => dr.put(svcDraft)).catch(() => {});
    render();
  }
  if (t.id === "svcFair") svcSetFair(t.value);
  if (t.id === "svcPer") {
    svcAn = t.value;
    if (svcAn === "custom") {
      const day = svcToday();
      if (!svcAnFrom) svcAnFrom = isoAdd(day, -29);
      if (!svcAnTo) svcAnTo = day;
    }
    render();
  }
  if (t.id === "svcFrom") {
    svcAnFrom = t.value;
    render();
  }
  if (t.id === "svcTo") {
    svcAnTo = t.value;
    render();
  }
  if (t.id === "svcLogDay") {
    svcLogDay = t.value;
    render();
  }
  if (t.id === "sxM") {
    const d = $("#sxD");
    if (d) {
      d.disabled = t.value !== "date";
      if (!d.disabled && !d.value) d.value = svcToday();
    }
  }
});
document.addEventListener("focusin", (e) => {
  const et = e.target.closest?.("#edScroll [data-et]");
  if (et && edDraft) edSelectText(et.dataset.et);
});
document.addEventListener("focusout", (e) => {
  if (!edDraft) return;
  const et = e.target.closest?.("#edScroll [data-et]");
  if (!et || !et.isConnected) return;
  setTimeout(() => {
    if (!edDraft || !$("#edScroll")) return;
    if (edDrag || document.activeElement?.matches?.("#edScroll [data-et]")) return;
    if (document.body.classList.contains("ed-printing")) return;
    edRenderPages();
  }, 0);
});
document.addEventListener("pointerdown", (e) => {
  if (!edDraft || !$("#edScroll")?.contains(e.target)) return;
  if (e.target.closest?.("[data-et]")) return;
  const rs = e.target.closest?.("[data-ed-rs]"),
    imgW = e.target.closest?.("[data-ed-img]"),
    wmEl = e.target.closest?.("[data-ed-wm]"),
    pageEl = e.target.closest?.(".pr-page");
  if ((!rs && !imgW && !wmEl) || !pageEl) return;
  const dim = edDims(edDraft.page),
    rect = pageEl.getBoundingClientRect();
  if (!rect.width) return;
  const mmPerPx = dim.w / rect.width;
  if (wmEl) {
    const w = edDraft.watermark;
    edDrag = { type: "wm", startX: e.clientX, startY: e.clientY, x: +w.x || 0, y: +w.y || 0, mmPerPx };
  } else if (imgW) {
    const k = imgW.dataset.edImg,
      im = edDraft.images[k];
    if (!im) return;
    edSelImg = k;
    edSelText = "";
    $$("#edScroll .pr-imgw").forEach((x) => x.classList.toggle("pr-sel", x.dataset.edImg === k));
    $$("#edScroll .pr-t.pr-sel").forEach((x) => x.classList.remove("pr-sel"));
    if (rs) {
      edDrag = { type: "resize", k, startX: e.clientX, startY: e.clientY, w: +im.w || 30, mmPerPx };
    } else {
      edDrag = { type: "img", k, startX: e.clientX, startY: e.clientY, x: +im.x || 0, y: +im.y || 0, mmPerPx };
    }
  }
  if (edDrag) e.preventDefault();
});
document.addEventListener("pointermove", (e) => {
  if (!edDrag || !edDraft) return;
  const dx = (e.clientX - edDrag.startX) * edDrag.mmPerPx,
    dy = (e.clientY - edDrag.startY) * edDrag.mmPerPx,
    dim = edDims(edDraft.page);
  if (edDrag.type === "wm") {
    const w = edDraft.watermark,
      mx = Math.max(10, dim.w / 2 - 10),
      my = Math.max(10, dim.h / 2 - 10);
    w.x = Math.round(edClamp(edDrag.x + dx, -mx, mx) * 10) / 10;
    w.y = Math.round(edClamp(edDrag.y + dy, -my, my) * 10) / 10;
    $$("#edScroll .pr-wm").forEach((el) => {
      el.style.transform = `translate(calc(-50% + ${w.x}mm), calc(-50% + ${w.y}mm)) rotate(-30deg)`;
    });
  } else if (edDrag.type === "img") {
    const im = edDraft.images[edDrag.k],
      ratio = +im.ratio || 0.5;
    im.x = Math.round(edClamp(edDrag.x + dx, 0, Math.max(0, dim.w - im.w)) * 10) / 10;
    im.y = Math.round(edClamp(edDrag.y + dy, 0, Math.max(0, dim.h - im.w * ratio)) * 10) / 10;
    $$(`#edScroll [data-ed-img="${edDrag.k}"]`).forEach((el) => {
      el.style.left = im.x + "mm";
      el.style.top = im.y + "mm";
    });
  } else if (edDrag.type === "resize") {
    const im = edDraft.images[edDrag.k],
      ratio = +im.ratio || 0.5;
    im.w = Math.round(edClamp(edDrag.w + dx, 5, Math.min(150, dim.w)) * 10) / 10;
    im.x = edClamp(+im.x || 0, 0, Math.max(0, dim.w - im.w));
    im.y = edClamp(+im.y || 0, 0, Math.max(0, dim.h - im.w * ratio));
    $$(`#edScroll [data-ed-img="${edDrag.k}"]`).forEach((el) => {
      el.style.width = im.w + "mm";
      el.style.left = im.x + "mm";
      el.style.top = im.y + "mm";
    });
  }
});
document.addEventListener("pointerup", () => {
  if (!edDrag) return;
  edDrag = null;
  if (edDraft && $("#edScroll")) {
    edRenderPages();
    edRefreshSide();
  }
});
const rowOf = (e) => e.target.closest?.("tr[data-id]"),
  clrDrop = () => {
    $$("tr.over,tr.drop-after").forEach((r) =>
      r.classList.remove("over", "drop-after"),
    );
    dropT = null;
  },
  clr = () => {
    $$("tr.over,tr.drop-after,tr.dragging").forEach((r) =>
      r.classList.remove("over", "drop-after", "dragging"),
    );
    dropT = null;
  };
let dropT = null;
const dragBefore = (r, e, tid) => {
  const rc = r.getBoundingClientRect();
  if (e.clientY && rc.height) return e.clientY < rc.top + rc.height / 2;
  const list = groupByStatus(people.filter((p) => p.cat === view)),
    tIdx = list.findIndex((p) => p.id === tid),
    last = Math.max(...drag.ids.map((id) => list.findIndex((p) => p.id === id)));
  return tIdx < 0 ? true : !(last < tIdx);
};
document.addEventListener("dragstart", (e) => {
  const h = e.target.closest?.(".h"),
    r = rowOf(e);
  drag = null;
  if (sort || !h || !r) return;
  const id = r.dataset.id,
    p = people.find((x) => x.id === id);
  if (!p || p.cat !== view) return;
  let ids = [id];
  if (sel.has(id) && sel.size > 1) {
    const picked = groupByStatus(
      people.filter((x) => x.cat === view && sel.has(x.id)),
    );
    if (!picked.length || picked.some((x) => x.status !== p.status)) return;
    ids = picked.map((x) => x.id);
  }
  drag = { ids, status: p.status };
  e.dataTransfer?.setData("text/plain", ids.join(","));
  if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  $$("tbody tr[data-id]").forEach((x) =>
    x.classList.toggle("dragging", ids.includes(x.dataset.id)),
  );
});
document.addEventListener("dragover", (e) => {
  const r = rowOf(e);
  if (!drag || !r) return;
  const tid = r.dataset.id,
    p = people.find((x) => x.id === tid);
  if (
    drag.ids.includes(tid) ||
    !p ||
    p.cat !== view ||
    p.status !== drag.status
  ) {
    if (dropT || $("tbody tr.over")) clrDrop();
    return;
  }
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  const before = dragBefore(r, e, tid);
  if (!dropT || dropT.id !== tid || dropT.before !== before) {
    clrDrop();
    r.classList.add("over");
    r.classList.toggle("drop-after", !before);
    dropT = { id: tid, before };
  }
});
document.addEventListener("drop", (e) => {
  const r = rowOf(e);
  const cur = drag;
  if (!r || !cur) return;
  const tid = r.dataset.id,
    p = people.find((x) => x.id === tid);
  if (
    cur.ids.includes(tid) ||
    !p ||
    p.cat !== view ||
    p.status !== cur.status
  ) {
    drag = null;
    clr();
    return;
  }
  e.preventDefault();
  const before =
    dropT && dropT.id === tid ? dropT.before : dragBefore(r, e, tid);
  drag = null;
  clr();
  moveMany(cur.ids, tid, before);
});
document.addEventListener("dragend", () => {
  drag = null;
  clr();
});
setInterval(() => {
  if (db) alerts();
}, 60000);
setInterval(() => autoBackup(), 18e5);
setInterval(() => {
  if (db) abRetry();
}, 12e4);
document.addEventListener("visibilitychange", () => {
  if (db) {
    alerts();
    abRetry();
  }
});
window.addEventListener("focus", () => {
  if (db) abRetry();
});
openDB()
  .then((d) => {
    db = d;
    navigator.storage?.persist?.();
    return refresh();
  })
  .then(() => autoBackup())
  .then(() => abInit())
  .catch(() => ($("main").textContent = "تعذر فتح قاعدة البيانات"));
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol))
  navigator.serviceWorker.register("sw.js").catch(() => {});
