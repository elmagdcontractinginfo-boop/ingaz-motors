/* Backup of all Ingaz data to the owner's Google Drive (folder "إنجاز موتورز - نسخ احتياطية"):
   one full JSON file (can be re-imported) + one Excel workbook for reading. */
window.IngazBackup = (function () {
  var FOLDER = "إنجاز موتورز - نسخ احتياطية";
  var COLLS = ["config", "members", "profiles", "approvals", "cars", "carcosts", "pconf", "pexc", "plines", "staff", "ledgers", "lrows", "lchunks", "coa", "blobs", "gl", "fin"];
  var TOKEN_KEY = "ingaz-drive-token";

  async function driveToken() {
    try { var t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || "null"); if (t && t.exp > Date.now()) return t.v; } catch (e) {}
    var p = new firebase.auth.GoogleAuthProvider();
    p.addScope("https://www.googleapis.com/auth/drive.file");
    p.setCustomParameters({ login_hint: firebase.auth().currentUser.email });
    var r = await firebase.auth().currentUser.reauthenticateWithPopup(p);
    var v = r.credential && r.credential.accessToken;
    if (!v) throw new Error("Google ما اداش صلاحية الـ Drive");
    try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ v: v, exp: Date.now() + 50 * 60000 })); } catch (e) {}
    return v;
  }
  async function api(tok, url, opt) {
    opt = opt || {}; opt.headers = Object.assign({ Authorization: "Bearer " + tok }, opt.headers || {});
    var r = await fetch(url, opt);
    if (!r.ok) throw new Error("Drive " + r.status + ": " + (await r.text()).slice(0, 200));
    return r.json();
  }
  async function folderId(tok) {
    var q = encodeURIComponent("name='" + FOLDER + "' and mimeType='application/vnd.google-apps.folder' and trashed=false");
    var l = await api(tok, "https://www.googleapis.com/drive/v3/files?fields=files(id)&q=" + q);
    if (l.files && l.files.length) return l.files[0].id;
    var f = await api(tok, "https://www.googleapis.com/drive/v3/files?fields=id", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: FOLDER, mimeType: "application/vnd.google-apps.folder" })
    });
    return f.id;
  }
  async function upload(tok, parent, name, mime, blob) {
    var meta = new Blob([JSON.stringify({ name: name, parents: [parent] })], { type: "application/json" });
    var fd = new FormData(); fd.append("metadata", meta); fd.append("file", blob, name);
    return api(tok, "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name", { method: "POST", body: fd });
  }
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise(function (ok, no) {
      var s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
      s.onload = ok; s.onerror = function () { no(new Error("مكتبة Excel ما اتحملتش")); }; document.head.appendChild(s);
    });
  }
  async function collect(db, say) {
    var docs = {};
    for (var i = 0; i < COLLS.length; i++) {
      var s = await db.collection(COLLS[i]).get();
      s.docs.forEach(function (d) { docs[COLLS[i] + "/" + d.id] = d.data(); });
    }
    var mem = await db.collection("members").get();
    for (var j = 0; j < mem.docs.length; j++) {
      var uid = mem.docs[j].id, it = await db.collection("entries/" + uid + "/items").get();
      it.docs.forEach(function (d) { docs["entries/" + uid + "/items/" + d.id] = d.data(); });
    }
    say("اتجمع " + Object.keys(docs).length + " مستند");
    return docs;
  }
  function workbook(docs) {
    var wb = XLSX.utils.book_new(), led = {}, rows = [], cars = [], coa = [], ent = [];
    for (var p in docs) {
      var d = docs[p], seg = p.split("/");
      if (seg[0] === "ledgers") led[seg[1]] = d;
      if (seg[0] === "lrows") rows.push(Object.assign({ ledger: d.ledger }, d));
      if (seg[0] === "lchunks") (d.rows || []).forEach(function (r) { rows.push(Object.assign({ ledger: d.ledger }, r)); });
      if (seg[0] === "cars") cars.push(Object.assign({ id: seg[1] }, d));
      if (seg[0] === "coa") (d.rows || []).forEach(function (r) { coa.push({ "كود": r[0], "حساب رئيسى": r[1], "حساب عام": r[2], "حساب فرعى": r[3], "التوجيه": r[4], "التبويب": r[5], "تفصيلى": r[6] }); });
      if (seg[0] === "entries") ent.push(Object.assign({ "صاحب العهدة": seg[1], id: seg[3] }, d, { docs: (d.docs || []).length }));
    }
    var flat = function (a) { return a.map(function (o) { var x = {}; for (var k in o) x[k] = (o[k] && typeof o[k] === "object") ? JSON.stringify(o[k]) : o[k]; return x; }); };
    var L = rows.map(function (r) { var g = led[r.ledger] || {}; return Object.assign({ "الدفتر": g.name || r.ledger || "", "الكود": g.code || "" }, r); });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flat(L)), "الدفاتر");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flat(ent)), "العهد والمصروفات");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flat(cars)), "العربيات");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(coa), "شجرة الحسابات");
    return new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  async function run(db, say) {
    say = say || function () {};
    var tok = await driveToken();
    say("✔ اتربط بالـ Drive");
    var docs = await collect(db, say);
    await loadXlsx();
    var stamp = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
    var fid = await folderId(tok);
    var j = new Blob([JSON.stringify({ format: "ingaz-export-1", exportedAt: new Date().toISOString(), docs: docs })], { type: "application/json" });
    await upload(tok, fid, "إنجاز-نسخة-كاملة_" + stamp + ".json", "application/json", j);
    say("✔ اترفع الملف الكامل");
    await upload(tok, fid, "إنجاز-دفاتر_" + stamp + ".xlsx", "", workbook(docs));
    say("✔ اترفع ملف Excel");
    await db.doc("config/backup").set({ at: new Date().toISOString(), docs: Object.keys(docs).length });
    say("✔ النسخة الاحتياطية خلصت — في فولدر «" + FOLDER + "» على الـ Drive");
  }
  return { run: run };
})();
