# Asteron Dubbing Bot (MongoDB + Termux + Node.js)

Telegram uchun tez va qulay fandub (anime/serial) boti. Ma'lumotlar MongoDB da, videolar esa Telegram `file_id` orqali saqlanadi.

## Ishga tushirish

1. `.env` faylidagi `MONGODB_URI` ga o'zingizning MongoDB Atlas (yoki lokal MongoDB) manzilingizni kiriting.
2. Termuxda ishga tushiring:
```bash
npm install
npm start
```

Agar loyiha papkasida eski `data/db.json` mavjud bo'lsa, birinchi ishga tushishda undagi barcha ma'lumotlar avtomatik MongoDB ga ko'chiriladi.
