# AUTOHAUS

Avtomobillar katalogi uchun React, Vite va Express asosidagi kichik marketplace.

## Ishga tushirish

1. Node.js 20.19+ yoki 22.12+ o‘rnating.
2. `.env.example` faylidan `.env` nusxa yarating.
3. Loyihada `npm install` bajaring.
4. `npm run dev` bilan frontend va API serverini birga ishga tushiring.
5. Sayt Vite ko‘rsatgan manzilda, API esa `http://localhost:3005` manzilida ishlaydi.

MongoDB manzili (`MONGO_URI`) ko‘rsatilmasa yoki unga ulanib bo‘lmasa, API vaqtinchalik xotirada ishlaydi. Bu sinov uchun qulay, ammo server qayta ishga tushganda foydalanuvchilar o‘chib ketadi. Doimiy ma’lumot saqlash uchun `.env` ichida `MONGO_URI` va alohida `JWT_SECRET` belgilang.

## Buyruqlar

- `npm run dev` — API va frontendni ishga tushirish
- `npm run server` — faqat API serveri
- `npm run build` — production build
- `npm run lint` — ESLint tekshiruvi
