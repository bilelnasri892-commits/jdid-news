# jdid news (by joy)

موقع إخباري بسيط وخفيف (HTML + CSS + JS) يعتمد على **Firebase Firestore للقراءة فقط**.

## الملفات
- `index.html` — هيكل الصفحة.
- `styles.css` — التصميم (أحمر/أبيض) ومتجاوب (بطاقتان في السطر على الهاتف).
- `app.js` — جلب البيانات من Firestore وعرضها (ضع إعدادات Firebase هنا).

## ربط Firebase (سريع)
1. افتح `app.js`.
2. في أعلى الملف عدّل الكائن `FIREBASE_CONFIG` وضع قيم مشروعك من Firebase Console:
   - `apiKey`
   - `authDomain`
   - `projectId`
   - `storageBucket`
   - `messagingSenderId`
   - `appId`

## بيانات Firestore المتوقعة
### `posts` (Collection)
- `title` (string)
- `body` (string)
- `category` (string)
- `imageUrl` (string, اختياري)
- `createdAt` (Timestamp)

> يعرض الموقع آخر 30 خبرًا مرتبًا من الأحدث للأقدم.

### `ads` (Collection)
- `title` (string)
- `description` (string)
- `imageUrl` (string, اختياري)
- `whatsapp` (string, اختياري)
- `phone` (string, اختياري)
- `facebook` (string, اختياري)
- `createdAt` (Timestamp)
- `active` (boolean) — يظهر الإعلان فقط إذا كان `true`

### `settings/contact` (Document)
- `whatsapp` (string, اختياري)
- `phone` (string, اختياري)
- `facebook` (string, اختياري)

## قواعد Firestore (قراءة فقط)
```txt
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read: if true;
      allow write: if false;
    }
  }
}
```

## التشغيل
افتح `index.html` مباشرة في المتصفح (أو استخدم Live Server).
