/* Firebase bridge: gives the app the same claude.use("db"/"user"/"assets"/"downloads") API it had on claude.ai,
   backed by Firestore, Firebase Auth (Google sign-in) and Firebase Storage. */
(function () {
  var cfg = window.FIREBASE_CONFIG || {};
  var notConfigured = !cfg.projectId;
  var app, fs, auth, st;
  if (!notConfigured) {
    app = firebase.initializeApp(cfg);
    fs = firebase.firestore();
    // FB_PERSIST false = this browser can't keep unsent records on the device if the app is closed
    try { fs.enablePersistence({ synchronizeTabs: true }).then(function () { window.FB_PERSIST = true; }, function () { window.FB_PERSIST = false; }); } catch (e) { window.FB_PERSIST = false; }
    auth = firebase.auth();
    st = true;
  }
  var ME = null, ACCESS = null;
  var emailId = function (u) { return String(u.email || "").toLowerCase(); };

  function overlay(html) {
    var o = document.getElementById("fb-gate");
    if (!o) { o = document.createElement("div"); o.id = "fb-gate"; document.body.appendChild(o); }
    o.innerHTML = html; o.hidden = false; return o;
  }
  function hideGate() { var o = document.getElementById("fb-gate"); if (o) o.hidden = true; }
  var LOGO = '<img src="../icon-512.png" alt="" style="width:150px">';

  function showLogin(msg) {
    var o = overlay(LOGO + '<h2>إنجاز موتورز</h2><p>سجّل دخول بحساب Google بتاعك</p>' +
      '<button id="fb-login">الدخول بحساب Google</button><p class="fb-err">' + (msg || "") + '</p>');
    o.querySelector("#fb-login").onclick = function () {
      var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
      auth.signInWithPopup(p).catch(function (e) {
        if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) return auth.signInWithRedirect(p);
        showLogin("ما قدرناش نسجّل الدخول: " + ((e && e.code) || "خطأ"));
      });
    };
  }

  var ready = new Promise(function (resolve) {
    if (notConfigured) {
      document.addEventListener("DOMContentLoaded", function () {
        overlay(LOGO + "<h2>إنجاز موتورز</h2><p>البرنامج لسه ما اتربطش بقاعدة البيانات (Firebase).</p>");
      });
      return;
    }
    auth.getRedirectResult().catch(function () {});
    auth.onAuthStateChanged(async function (u) {
      if (!u) { ME = null; showLogin(); return; }
      if (ME && ME.uid === u.uid) return;
      ME = u;
      var id = emailId(u);
      try { await fs.doc("profiles/" + id).set({ name: u.displayName || id, email: id, photo: u.photoURL || "", seenAt: new Date().toISOString() }, { merge: true }); } catch (e) {}
      var a = await fs.doc("config/access").get().catch(function () { return null; });
      // only the company account may become the owner (checked by a hash so the address is not published here)
      var OWNER_HASH = "a4ea62297fe6e8a1d7b7cd28134d21c94164b6625dedb1d7ebfb6db7ca7a8f7c";
      var idHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id))), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
      if (a && !a.exists && idHash !== OWNER_HASH) {
        var o2 = overlay(LOGO + "<h2>البرنامج لسه ما اتفعّلش</h2><p>لازم حساب Google بتاع شركة إنجاز يدخل الأول ويفعّل البرنامج.</p><button id='fb-out' class='sec'>دخول بحساب تاني</button>");
        o2.querySelector("#fb-out").onclick = function () { auth.signOut(); };
        return;
      }
      if (a && !a.exists) {
        // first ever sign-in: the accounts manager claims ownership
        var o = overlay(LOGO + "<h2>تفعيل البرنامج</h2><p>ده أول دخول على البرنامج. الحساب <b>" + id +
          "</b> هيبقى المالك (مدير الحسابات) وله كل الصلاحيات.</p><button id='fb-claim'>تفعيل كمالك</button> <button id='fb-out' class='sec'>خروج</button>");
        o.querySelector("#fb-out").onclick = function () { auth.signOut(); };
        await new Promise(function (r) {
          o.querySelector("#fb-claim").onclick = function () {
            fs.doc("config/access").set({ owner: id, admins: [id] }).then(r, function (e) { alert("فشل التفعيل: " + e.code); });
          };
        });
        a = await fs.doc("config/access").get();
      }
      ACCESS = (a && a.exists && a.data()) || { owner: "", admins: [] };
      hideGate();
      addSignOut(id);
      if (id === ACCESS.owner) ownerExtras();
      resolve();
    });
  });

  function addSignOut(id) {
    if (document.getElementById("fb-out-btn")) return;
    var out = function () { if (confirm("تسجيل خروج من " + id + "؟")) auth.signOut().then(function () { location.reload(); }); };
    var switchAcc = function () {
      var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
      auth.signInWithPopup(p).then(function () { location.reload(); }, function (e) {
        if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) return auth.signInWithRedirect(p);
        if (e && e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") alert("ما قدرناش نبدّل الحساب: " + e.code);
      });
    };
    var b = document.createElement("button"); b.id = "fb-out-btn"; b.title = id;
    var who = document.querySelector("header.top .who");
    if (!who) { b.textContent = "خروج"; b.onclick = out; document.body.appendChild(b); return; }
    // ▾ next to the user's name: a small menu to switch to another Google account or sign out
    b.textContent = "▾"; b.setAttribute("aria-label", "الحساب"); b.setAttribute("aria-haspopup", "menu");
    b.style.cssText = "position:static;flex:none;opacity:1;border:1px solid var(--line,#E3E0D6);border-radius:10px;padding:2px 10px;" +
      "background:var(--green-soft,#E3F1EC);color:var(--green,#0B3D33);font:700 16px system-ui,sans-serif;line-height:1.4;cursor:pointer";
    var nm = who.querySelector("b"); if (nm) nm.style.maxWidth = "34vw";
    var menu = document.createElement("div"); menu.setAttribute("role", "menu"); menu.hidden = true;
    menu.style.cssText = "position:fixed;z-index:70;min-width:200px;background:var(--surface,#fff);border:1px solid var(--line,#E3E0D6);border-radius:12px;" +
      "box-shadow:0 8px 24px rgba(0,0,0,.14);padding:6px;font-family:Cairo,system-ui,Tahoma,sans-serif;direction:rtl";
    var item = function (txt, fn) {
      var x = document.createElement("button"); x.type = "button"; x.setAttribute("role", "menuitem"); x.textContent = txt;
      x.style.cssText = "display:block;width:100%;text-align:right;border:0;background:none;padding:10px 12px;border-radius:8px;font:700 14px inherit;font-family:inherit;color:var(--green,#0B3D33);cursor:pointer";
      x.onclick = function () { menu.hidden = true; fn(); }; return x;
    };
    var em = document.createElement("div"); em.textContent = id;
    em.style.cssText = "padding:6px 12px 8px;font-size:12px;color:var(--muted,#66706B);border-bottom:1px solid var(--line,#E3E0D6);margin-bottom:4px;direction:ltr;text-align:right";
    menu.append(em, item("📁 فولدر التنزيل", function () { window.injazDL && window.injazDL.pick(); }), item("⇅ الدخول بحساب تاني", switchAcc), item("خروج", out));
    document.body.appendChild(menu);
    b.onclick = function (e) {
      e.stopPropagation();
      if (!menu.hidden) { menu.hidden = true; return; }
      var r = b.getBoundingClientRect(); menu.style.top = (r.bottom + 6) + "px"; menu.style.left = Math.max(8, r.left) + "px"; menu.hidden = false;
    };
    document.addEventListener("click", function (e) { if (!menu.contains(e.target)) menu.hidden = true; });
    who.parentNode.insertBefore(b, who.nextSibling);
  }


  // owner: a tools button, and a daily reminder to back up to Google Drive
  async function ownerExtras() {
    if (/tools\.html/.test(location.pathname)) return;
    var t = document.createElement("a"); t.id = "fb-tools-btn"; t.href = "tools.html"; t.textContent = "⚙️ أدوات";
    // in the top bar right after the "إنجاز موتورز — معرض السيارات" title
    var title = document.querySelector("header.top .t");
    if (title) {
      t.style.cssText = "flex:none;border:1px solid var(--line,#E3E0D6);border-radius:10px;padding:5px 10px;background:var(--green-soft,#E3F1EC);" +
        "color:var(--green,#0B3D33);font:700 12px Cairo,system-ui,Tahoma,sans-serif;text-decoration:none;white-space:nowrap";
      // phones: icon only, so the title stays on one line
      var narrow = function () { var n = window.innerWidth < 560; t.textContent = n ? "⚙️" : "⚙️ أدوات"; t.title = "أدوات"; t.style.padding = n ? "4px 8px" : "5px 10px"; };
      narrow(); window.addEventListener("resize", narrow);
      title.style.whiteSpace = "nowrap"; title.style.overflow = "hidden";
      Array.prototype.forEach.call(title.children, function (c) { c.style.overflow = "hidden"; c.style.textOverflow = "ellipsis"; });
      var logo = document.querySelector("header.top img"); if (logo && window.innerWidth < 400) logo.style.height = "36px";
      title.parentNode.insertBefore(t, title.nextSibling);
    } else {
      t.style.cssText = "position:fixed;left:70px;bottom:calc(8px + env(safe-area-inset-bottom,0px));z-index:50;border-radius:10px;padding:6px 10px;background:#e6ece9;color:#1E4D3A;font:12px system-ui,Tahoma,sans-serif;text-decoration:none;opacity:.85";
      document.body.appendChild(t);
    }
    try {
      var b = await fs.doc("config/backup").get();
      var last = b.exists ? Date.parse(b.data().at) : 0;
      if (Date.now() - last > 24 * 3600e3) {
        var n = document.createElement("a"); n.href = "tools.html#backup";
        n.textContent = "☁️ ما اتعملتش نسخة احتياطية النهارده على Google Drive — دوس هنا";
        n.style.cssText = "position:fixed;right:8px;left:8px;top:calc(8px + env(safe-area-inset-top,0px));z-index:60;background:#B8893A;color:#fff;padding:10px;border-radius:10px;text-align:center;font:700 13px system-ui,Tahoma,sans-serif;text-decoration:none";
        document.body.appendChild(n);
        setTimeout(function () { n.remove(); }, 15000);
      }
    } catch (e) {}
  }

  var isAdmin = function () { var id = emailId(ME); return id === ACCESS.owner || (ACCESS.admins || []).indexOf(id) >= 0; };

  var userApi = {
    id: async function () { return emailId(ME); },
    isOwner: async function () { return emailId(ME) === ACCESS.owner; },
    canEdit: async function () { return isAdmin(); },
    can: async function () { return true; },
    me: async function () { return { name: ME.displayName || emailId(ME), email: emailId(ME) }; },
    profiles: async function (ids) {
      var out = {};
      await Promise.all(ids.map(function (i) {
        return fs.doc("profiles/" + i).get().then(function (s) { if (s.exists) out[i] = s.data(); }, function () {});
      }));
      return out;
    }
  };

  // only pictures and PDF (plus Word for management); anything else could run as a page inside the app
  var VIEW_TYPES = /^(image\/(jpeg|png|webp|gif|heic|heif|bmp)|application\/pdf)$/;
  var WORD_TYPES = /^application\/(msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/;
  var EXT_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", heif: "image/heif", bmp: "image/bmp", pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  function fileType(b) { // some phones and computers send no type for HEIC or Word: use the name then
    var t = String(b.type || "").toLowerCase().split(";")[0];
    if (!t || t === "application/octet-stream") t = EXT_TYPES[(String(b.name || "").match(/\.([a-z0-9]+)$/i) || ["", ""])[1].toLowerCase()] || "";
    return VIEW_TYPES.test(t) || (WORD_TYPES.test(t) && isAdmin()) ? t : "";
  }
  function rid() { var a = new Uint8Array(16); crypto.getRandomValues(a); return Array.from(a, function (x) { return x.toString(16).padStart(2, "0"); }).join(""); }
  var assetsApi = {
    upload: async function (blob) {
      var id = rid(), type = fileType(blob);
      if (!type) { var bt = new Error("النوع ده مش مسموح — ارفع صورة أو PDF"); bt.code = "bad_type"; throw bt; }
      if (blob.size > 4 * 1024 * 1024) { var big = new Error("الملف أكبر من 4 ميجا"); big.code = "too_large"; throw big; }
      var b64 = await new Promise(function (r, j) { var f = new FileReader(); f.onload = function () { r(String(f.result).split(",")[1]); }; f.onerror = j; f.readAsDataURL(blob); });
      var CH = 900000, n = Math.ceil(b64.length / CH), ws = [];
      for (var i = 0; i < n; i++) ws.push(fs.doc("blobs/" + id + "_" + i).set({ d: b64.slice(i * CH, (i + 1) * CH) }));
      ws.push(fs.doc("blobs/" + id).set({ type: type, parts: n, size: blob.size, by: emailId(ME), at: new Date().toISOString() }));
      // offline, these writes wait on the device and go out when the connection is back, so don't block the form on them
      var all = Promise.all(ws), queued = await Promise.race([all.then(function () { return false; }), new Promise(function (r) { setTimeout(function () { r(true); }, navigator.onLine ? 45000 : 300); })]);
      if (queued) all.catch(function () { if (typeof window.toast === "function") window.toast("المستند ما اتبعتش — ارفعه تاني على الحركة"); });
      return { id: id, url: "/_blob/" + id, sizeBytes: blob.size, contentType: blob.type };
    }
  };
  // documents saved as "/_blob/<id>" open from Firebase Storage
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="/_blob/"]'); if (!a || !st) return;
    e.preventDefault();
    var id = a.getAttribute("href").slice(7).replace(/[^A-Za-z0-9]/g, "");
    var w = window.open("", "_blank");
    (async function () {
      var m = await fs.doc("blobs/" + id).get();
      if (!m.exists) throw 0;
      var parts = await Promise.all(Array.from({ length: m.data().parts }, function (_, i) { return fs.doc("blobs/" + id + "_" + i).get(); }));
      var bin = atob(parts.map(function (p) { return p.data().d; }).join("")), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var mt = String(m.data().type || ""), safe = VIEW_TYPES.test(mt) || WORD_TYPES.test(mt);
      var u = URL.createObjectURL(new Blob([arr], { type: safe ? mt : "application/octet-stream" })); // an unknown type is downloaded, never opened
      if (w) w.location = u; else location.href = u;
    })().catch(function (e) { if (w) w.close(); alert(e && e.code === "permission-denied" ? "المستند ده مش متاح لحسابك." : "المستند ده مش موجود (ممكن يكون لسه ما اتنقلش)."); });
  }, true);

  // فولدر التنزيل (زي BOSTA): على كروم/إيدج في الكمبيوتر، الملفات بتتحفظ في الفولدر اللي اتختار مرة واحدة
  var DL = {
    ok: typeof window.showDirectoryPicker === "function",
    db: function () { return new Promise(function (res, rej) { var r = indexedDB.open("injaz-dl", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); },
    get: async function () { try { var db = await DL.db(); return await new Promise(function (res) { var q = db.transaction("kv").objectStore("kv").get("dir"); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; }); } catch (e) { return null; } },
    put: async function (h) { var db = await DL.db(); await new Promise(function (res, rej) { var t = db.transaction("kv", "readwrite"); if (h) t.objectStore("kv").put(h, "dir"); else t.objectStore("kv").delete("dir"); t.oncomplete = res; t.onerror = function () { rej(t.error); }; }); },
    pick: async function () {
      if (!DL.ok) { alert("اختيار فولدر التنزيل شغال على كروم أو إيدج في الكمبيوتر بس. على الموبايل الملفات بتنزل في التنزيلات العادية."); return; }
      try { var h = await window.showDirectoryPicker({ id: "injaz-dl", mode: "readwrite" }); await DL.put(h); alert("تمام — أي كشف هتنزله هيتحفظ في الفولدر: " + h.name); }
      catch (e) { if (e && e.name !== "AbortError") alert("ما قدرتش أحفظ الفولدر: " + (e.message || e)); }
    },
    write: async function (blob, name) { // true = saved in the chosen folder
      var h = await DL.get(); if (!h) return false;
      try {
        var perm = await h.queryPermission({ mode: "readwrite" });
        if (perm !== "granted") perm = await h.requestPermission({ mode: "readwrite" });
        if (perm !== "granted") return false;
        var base = name.replace(/(\.[^.]+)?$/, ""), ext = (name.match(/\.[^.]+$/) || [""])[0], fn = name, i = 1;
        for (;;) { try { await h.getFileHandle(fn); fn = base + " (" + (i++) + ")" + ext; } catch (e) { break; } }
        var f = await h.getFileHandle(fn, { create: true }), w = await f.createWritable(); await w.write(blob); await w.close();
        if (typeof window.toast === "function") window.toast("اتحفظ في " + h.name + ": " + fn);
        return true;
      } catch (e) { return false; }
    }
  };
  window.injazDL = DL;

  var downloadsApi = {
    save: async function (o) {
      var d = o.data instanceof Blob ? o.data : new Blob([o.data == null ? "" : o.data], { type: /\.csv$/i.test(o.filename || "") ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8" });
      if (DL.ok && await DL.write(d, o.filename || "file")) return;
      var u = URL.createObjectURL(d), a = document.createElement("a");
      a.href = u; a.download = o.filename || "file"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
    }
  };

  window.claude = {
    use: async function (name) {
      await ready;
      if (name === "db") return fs;
      if (name === "user") return userApi;
      if (name === "assets") return assetsApi;
      if (name === "downloads") return downloadsApi;
      return null;
    }
  };
})();
