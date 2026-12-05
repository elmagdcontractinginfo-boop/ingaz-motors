# نقل برنامج إنجاز موتورز إلى Firebase: نقطة التوقف

## الموجود في الـ repo
| الملف | وظيفته |
|---|---|
| `index.html` + `manifest.webmanifest` + `sw.js` + الأيقونات | صفحة فتح البرنامج القديم (claude.ai artifact) بأيقونة إنجاز موتورز |
| `app/index.html` | البرنامج كامل على Firebase (مبني من صفحة الـ artifact) |
| `app/fb-shim.js` | بيدي البرنامج نفس واجهة `claude.use("db"/"user"/"assets"/"downloads")`، وهو شغال على Firestore والدخول بحساب Google. ملفات الفواتير متخزنة في Firestore (مجموعة `blobs`، مقسمة لأجزاء base64) |
| `app/firebase-config.js` | **فاضي — لازم يتحط فيه firebaseConfig بتاع المشروع** |
| `firestore.rules` | قواعد الحماية، بنفس صلاحيات النسخة القديمة |
| `build-app.py` | بيعيد بناء `app/index.html` من صفحة الـ artifact: `python3 build-app.py <artifact.html> app/index.html` |

## الصلاحيات
- `config/access` = `{owner, admins[]}` بالإيميلات.
- أول من يسجّل دخول هو اللي يفعّل نفسه كمالك.
- `user.id()` = الإيميل بحروف صغيرة.

## الخطوات الجاية
1. تحط `firebaseConfig` في `app/firebase-config.js`، وبعدين push.
2. المستخدم:
   - يفعّل Google sign-in.
   - يضيف الدومين `elmagdcontractinginfo-boop.github.io` في Authorized domains.
   - ينشئ Firestore (production).
   - يلزق `firestore.rules` في تبويب Rules.
   - يفعّل GitHub Pages: الفرع main، والفولدر root.
3. مدير الحسابات يدخل الأول على `/app/` ويفعّل نفسه كمالك.
4. نقل البيانات من الـ artifact:
   - الرابط: https://claude.ai/artifact/Jef5QTQr1nx41wrXWGSp34
   - التصدير بـ ArtifactData.
   - استبدال معرّفات المستخدمين القديمة بالإيميلات: في `config/roles.users`، و`members`، و`entries/<uid>`، و`approvals` (المفتاح فيه `uid_entryId`)، وحقول `uid` و`by`.
   - استيراد البيانات بأداة استيراد في البرنامج (لسه هتتعمل) بإذن المالك.
   - مراجعة الأرصدة.
5. شاشة لإضافة المديرين (`admins`) من جوه البرنامج.
6. نسخة احتياطية يومية على Google Drive.
