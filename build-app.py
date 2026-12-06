# Builds app/index.html from the claude.ai artifact page + the Firebase bridge.
import re, sys
src = open(sys.argv[1], encoding="utf-8").read()
body = re.sub(r"^[\s\S]*?<body>", "", src, count=1)
body = re.sub(r"</body></html>\s*$", "", body)
# header subtitle
body = body.replace("<span>التشغيل اليومي</span>", "<span>معرض السيارات</span>", 1)
V = "10.12.2"
head = f'''<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#1E4D3A">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<link rel="icon" type="image/png" href="../favicon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="إنجاز موتورز">
<style>:root{{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}}body{{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}}img{{max-width:100%}}[hidden]{{display:none!important}}
#fb-gate{{position:fixed;inset:0;z-index:9999;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:20px;gap:6px;font-family:system-ui,Tahoma,sans-serif}}
#fb-gate button{{padding:13px 24px;border-radius:12px;border:0;background:#1E4D3A;color:#fff;font:700 16px system-ui,Tahoma,sans-serif;margin:6px}}#fb-gate button.sec{{background:#e6ece9;color:#1E4D3A}}#fb-gate .fb-err{{color:#b3261e}}
#fb-out-btn{{position:fixed;left:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));z-index:50;border:0;border-radius:10px;padding:6px 10px;background:#e6ece9;color:#1E4D3A;font:12px system-ui,Tahoma,sans-serif;opacity:.85}}</style>
<script src="https://www.gstatic.com/firebasejs/{V}/firebase-app-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/{V}/firebase-auth-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/{V}/firebase-firestore-compat.js"></script>
<script src="firebase-config.js"></script>
<script src="fb-shim.js"></script>
<script>if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function(){{}});</script>
</head><body>
'''
open(sys.argv[2], "w", encoding="utf-8").write(head + body + "\n</body></html>\n")
