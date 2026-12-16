/**
 * إنجاز موتورز — نسخة احتياطية تلقائية كل يوم على Google Drive (Google Apps Script).
 * بيشتغل على سيرفرات جوجل بحساب المالك، حتى لو محدش فتح البرنامج.
 *
 * التركيب (مرة واحدة):
 *   1) script.google.com → New project → الزق الملف ده مكان الكود اللي في Code.gs.
 *   2) Project Settings → علّم على "Show appsscript.json" → الزق محتوى appsscript.json.
 *   3) من فوق اختار الدالة setup → Run → وافق على الصلاحيات.
 *
 * بيعمل: ملف JSON كامل (ينفع يترفع تاني من ⚙️ أدوات) + ملف Excel للدفاتر،
 * في فولدر «إنجاز موتورز - نسخ احتياطية»، ويمسح النسخ الأقدم من KEEP_DAYS يوم.
 * وكمان: كل ربع ساعة يبعت إيميل للمراجِع لما تتسجل حركة جديدة، وللمعتمِد لما حركة تتراجع،
 * وكل يوم الساعة SUMMARY_HOUR يبعت ملخص بالحركات المستنية وأرصدة العهد.
 */
var PROJECT = "injaz-motors";
var FOLDER = "إنجاز موتورز - نسخ احتياطية";
var HOUR = 5;          // الساعة اللي النسخة بتتعمل فيها (بتوقيت القاهرة، 0-23)
var KEEP_DAYS = 30;    // النسخ الأقدم من كده بتتمسح
var SUMMARY_HOUR = 8;  // ميعاد الملخص اليومي على الإيميل (بتوقيت القاهرة)
var APP_URL = "https://injaz-motors.web.app/";
var COLLS = ["config", "members", "profiles", "approvals", "cars", "carcosts", "pconf", "pexc", "plines", "staff", "ledgers", "lrows", "lchunks", "coa", "blobs", "gl", "fin"];
var BASE = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents";

/** شغّلها مرة واحدة: بتعمل الجدول اليومي وبتاخد أول نسخة */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (["dailyBackup", "notifyNew", "dailySummary"].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("dailyBackup").timeBased().everyDays(1).atHour(HOUR).inTimezone("Africa/Cairo").create();
  ScriptApp.newTrigger("notifyNew").timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger("dailySummary").timeBased().everyDays(1).atHour(SUMMARY_HOUR).inTimezone("Africa/Cairo").create();
  notifyNew();   // first run only remembers what is already there, so nobody gets old movements by email
  dailyBackup();
}

function dailyBackup() {
  var docs = collect_();
  var stamp = Utilities.formatDate(new Date(), "Africa/Cairo", "yyyy-MM-dd_HH-mm");
  var folder = folder_();
  var json = JSON.stringify({ format: "ingaz-export-1", exportedAt: new Date().toISOString(), docs: docs });
  folder.createFile(Utilities.newBlob(json, "application/json", "إنجاز-نسخة-كاملة_" + stamp + ".json"));
  folder.createFile(excel_(docs, "إنجاز-دفاتر_" + stamp));
  cleanup_(folder);
  // so the app stops showing the "no backup today" reminder
  fetch_("PATCH", BASE + "/config/backup", { fields: { at: { stringValue: new Date().toISOString() }, docs: { integerValue: String(Object.keys(docs).length) }, by: { stringValue: "apps-script" } } });
  Logger.log("✔ نسخة " + stamp + ": " + Object.keys(docs).length + " مستند");
}

/* ---------- Firestore ---------- */
function fetch_(method, url, body) {
  var o = { method: method, muteHttpExceptions: true, headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "x-goog-user-project": PROJECT } };
  if (body) { o.contentType = "application/json"; o.payload = JSON.stringify(body); }
  var r = UrlFetchApp.fetch(url, o);
  if (r.getResponseCode() >= 300) throw new Error("Firestore " + r.getResponseCode() + ": " + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText() || "{}");
}
function list_(path) {
  var out = [], tok = "";
  do {
    var d = fetch_("GET", BASE + "/" + path + "?pageSize=300" + (tok ? "&pageToken=" + encodeURIComponent(tok) : ""));
    out = out.concat(d.documents || []); tok = d.nextPageToken;
  } while (tok);
  return out;
}
function val_(v) {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("referenceValue" in v) return v.referenceValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(val_);
  if ("mapValue" in v) return fields_(v.mapValue.fields || {});
  return null;
}
function fields_(f) { var o = {}; for (var k in f) o[k] = val_(f[k]); return o; }
function rel_(name) { return name.split("/documents/")[1]; }
function collect_() {
  var docs = {};
  COLLS.forEach(function (c) { list_(c).forEach(function (d) { docs[rel_(d.name)] = fields_(d.fields || {}); }); });
  Object.keys(docs).filter(function (p) { return p.indexOf("members/") === 0; }).forEach(function (p) {
    var uid = p.split("/")[1];
    list_("entries/" + encodeURIComponent(uid) + "/items").forEach(function (d) { docs[rel_(d.name)] = fields_(d.fields || {}); });
  });
  return docs;
}

/* ---------- Drive ---------- */
function folder_() {
  var it = DriveApp.getFoldersByName(FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER);
}
function cleanup_(folder) {
  var limit = Date.now() - KEEP_DAYS * 864e5, it = folder.getFiles();
  while (it.hasNext()) { var f = it.next(); if (/^إنجاز-/.test(f.getName()) && f.getDateCreated().getTime() < limit) f.setTrashed(true); }
}
function cell_(x) { return x === null || x === undefined ? "" : (typeof x === "object" ? JSON.stringify(x) : x); }
function sheet_(ss, title, objs) {
  var sh = ss.insertSheet(title), keys = [];
  objs.forEach(function (o) { for (var k in o) if (keys.indexOf(k) < 0) keys.push(k); });
  if (!keys.length) return;
  var rows = [keys].concat(objs.map(function (o) { return keys.map(function (k) { return cell_(o[k]); }); }));
  sh.getRange(1, 1, rows.length, keys.length).setValues(rows);
}
function excel_(docs, name) {
  var led = {}, rows = [], cars = [], coa = [], ent = [];
  for (var p in docs) {
    var d = docs[p], seg = p.split("/");
    if (seg[0] === "ledgers") led[seg[1]] = d;
    if (seg[0] === "lrows") rows.push(d);
    if (seg[0] === "lchunks") (d.rows || []).forEach(function (r) { var o = { ledger: d.ledger }; for (var k in r) o[k] = r[k]; rows.push(o); });
    if (seg[0] === "cars") { var c = { id: seg[1] }; for (var k in d) c[k] = d[k]; cars.push(c); }
    if (seg[0] === "coa") (d.rows || []).forEach(function (r) { coa.push({ "كود": r[0], "حساب رئيسى": r[1], "حساب عام": r[2], "حساب فرعى": r[3], "التوجيه": r[4], "التبويب": r[5], "تفصيلى": r[6] }); });
    if (seg[0] === "entries") { var e = { "صاحب العهدة": seg[1], id: seg[3] }; for (var k in d) e[k] = k === "docs" ? (d.docs || []).length : d[k]; ent.push(e); }
  }
  var L = rows.map(function (r) { var g = led[r.ledger] || {}, o = { "الدفتر": g.name || r.ledger || "", "الكود": g.code || "" }; for (var k in r) o[k] = r[k]; return o; });
  var ss = SpreadsheetApp.create(name), first = ss.getSheets()[0];
  sheet_(ss, "الدفاتر", L); sheet_(ss, "العهد والمصروفات", ent); sheet_(ss, "العربيات", cars); sheet_(ss, "شجرة الحسابات", coa);
  ss.deleteSheet(first);
  SpreadsheetApp.flush();
  var blob = UrlFetchApp.fetch("https://docs.google.com/spreadsheets/d/" + ss.getId() + "/export?format=xlsx",
    { headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() } }).getBlob().setName(name + ".xlsx");
  DriveApp.getFileById(ss.getId()).setTrashed(true);
  return blob;
}

/* ---------- إشعارات المراجعة والملخص اليومي ---------- */
var TYPE_NAMES = { expense: "مصروف", revenue: "إيراد", custody: "عهدة", advance: "سلفة", fuel: "وقود", oil: "زيوت", bank: "تسوية البنك" };
var STATUS_NAMES = { pending: "تحت المراجعة", reviewed: "اتراجعت — مستنية الاعتماد", approved: "معتمد", rejected: "مرفوض" };
function safeSeg_(s) { return String(s).replace(/[^A-Za-z0-9_\-.~:@+]/g, "-"); }
function doc_(path) { try { return fields_(fetch_("GET", BASE + "/" + path).fields || {}); } catch (e) { return null; } }
function state_() {
  var roles = (doc_("config/roles") || {}).users || {}, access = doc_("config/access") || {};
  var entries = [], appr = {};
  list_("approvals").forEach(function (d) { appr[rel_(d.name).split("/")[1]] = fields_(d.fields || {}); });
  list_("members").forEach(function (m) {
    var uid = rel_(m.name).split("/")[1];
    list_("entries/" + encodeURIComponent(uid) + "/items").forEach(function (d) {
      var e = fields_(d.fields || {}); e.id = rel_(d.name).split("/")[3]; e.uid = e.uid || uid;
      var a = appr[safeSeg_(e.uid + "_" + e.id)];
      e.status = !a ? "pending" : (e.updatedAt && a.at && e.updatedAt > a.at ? "pending" : a.status);
      entries.push(e);
    });
  });
  var withPerm = function (p) { return Object.keys(roles).filter(function (u) { return ((roles[u] || {}).perms || []).indexOf(p) >= 0; }); };
  var reviewers = withPerm("review"); if (access.owner && reviewers.indexOf(access.owner) < 0) reviewers.push(access.owner);
  return { roles: roles, entries: entries, reviewers: reviewers, approvers: withPerm("approve") };
}
function who_(st, u) { var r = st.roles[u]; return (r && r.label) || u; }
function money_(n) { return (Math.round((+n || 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function line_(st, e) {
  return (TYPE_NAMES[e.type] || e.type) + (e.kind ? " (" + e.kind + ")" : "") + (e.category ? " — " + e.category : "") +
    (e.desc ? " — " + e.desc : "") + " — " + money_(e.amount) + " ج.م — " + who_(st, e.uid) + " — " + (e.date || "");
}
function mail_(to, subject, rows, intro) {
  to = to.filter(function (x, i) { return x && to.indexOf(x) === i; }); if (!to.length) return;
  var html = '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:14px;line-height:1.8">' + (intro || "") +
    "<ul>" + rows.map(function (r) { return "<li>" + r.replace(/</g, "&lt;") + "</li>"; }).join("") + "</ul>" +
    '<p><a href="' + APP_URL + '">افتح برنامج إنجاز موتورز</a></p></div>';
  MailApp.sendEmail({ to: to.join(","), subject: subject, htmlBody: html, name: "إنجاز موتورز" });
}

/** كل ربع ساعة: حركة جديدة ← المراجِعين، حركة اتراجعت ← المعتمِدين */
function notifyNew() {
  var props = PropertiesService.getScriptProperties(), first = !props.getProperty("seen");
  var seen = JSON.parse(props.getProperty("seen") || "{}"), st = state_(), next = {}, toReview = [], toApprove = [];
  st.entries.forEach(function (e) {
    var k = e.uid + "/" + e.id;
    if (e.status !== "pending" && e.status !== "reviewed") return;   // finished ones are forgotten
    next[k] = e.status;
    if (seen[k] === e.status || first) return;
    (e.status === "pending" ? toReview : toApprove).push(line_(st, e));
  });
  props.setProperty("seen", JSON.stringify(next));
  if (toReview.length) mail_(st.reviewers, "إنجاز موتورز: " + toReview.length + " حركة جديدة محتاجة مراجعة", toReview, "<p>اتسجلت حركات جديدة ومستنية مراجعتك:</p>");
  if (toApprove.length) mail_(st.approvers, "إنجاز موتورز: " + toApprove.length + " حركة محتاجة اعتماد", toApprove, "<p>الحركات دي اتراجعت ومستنية الاعتماد النهائي:</p>");
}

/** كل يوم: الحركات المستنية + أرصدة العهد */
function dailySummary() {
  var st = state_();
  var pend = st.entries.filter(function (e) { return e.status === "pending"; }), rev = st.entries.filter(function (e) { return e.status === "reviewed"; });
  var bal = {};
  st.entries.forEach(function (e) {
    if (e.status === "rejected") return;
    var a = +e.amount || 0, v;
    if (e.type === "custody") v = e.kind === "رد عهدة" ? -a : a;
    else if (e.type === "bank") v = 0;   // bank reconciliation never touches anyone's custody
    else if (e.type === "revenue") v = a;
    else if (e.type === "advance") v = e.kind === "سلفة" ? -a : (e.kind === "سداد نقدي" ? a : 0);
    else v = -a;
    var b = bal[e.uid] || (bal[e.uid] = { all: 0, pend: 0 }); b.all += v; if (e.status !== "approved") b.pend += Math.abs(v);
  });
  var rows = [];
  rows.push("محتاجة مراجعة: " + pend.length + " حركة — مستنية اعتماد: " + rev.length + " حركة");
  pend.forEach(function (e) { rows.push("🟡 مراجعة: " + line_(st, e)); });
  rev.forEach(function (e) { rows.push("🔵 اعتماد: " + line_(st, e)); });
  Object.keys(bal).forEach(function (u) {
    rows.push("💼 عهدة " + who_(st, u) + ": الباقي " + money_(bal[u].all) + " ج.م" + (bal[u].pend ? " (منها " + money_(bal[u].pend) + " لسه ما اتعتمدتش)" : ""));
  });
  var day = Utilities.formatDate(new Date(), "Africa/Cairo", "yyyy-MM-dd");
  mail_(st.reviewers.concat(st.approvers), "إنجاز موتورز: ملخص يوم " + day, rows, "<p>ملخص النهارده:</p>");
}
