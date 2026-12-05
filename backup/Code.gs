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
 */
var PROJECT = "injaz-motors";
var FOLDER = "إنجاز موتورز - نسخ احتياطية";
var HOUR = 5;          // الساعة اللي النسخة بتتعمل فيها (بتوقيت القاهرة، 0-23)
var KEEP_DAYS = 30;    // النسخ الأقدم من كده بتتمسح
var COLLS = ["config", "members", "profiles", "approvals", "cars", "carcosts", "pconf", "pexc", "plines", "staff", "ledgers", "lrows", "lchunks", "coa", "blobs"];
var BASE = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents";

/** شغّلها مرة واحدة: بتعمل الجدول اليومي وبتاخد أول نسخة */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "dailyBackup") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("dailyBackup").timeBased().everyDays(1).atHour(HOUR).inTimezone("Africa/Cairo").create();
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
