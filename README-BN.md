# People Network Mart (PNM) — Starter Website

এটি PNM-এর প্রথম responsive frontend starter। এতে আছে:
- Mobile-friendly landing page
- Animated PNM logo concept
- Entertainment, Super Shop এবং Learning বিভাগ
- Basic navigation এবং visual styling

## গুরুত্বপূর্ণ
এটি এখনো সম্পূর্ণ ওয়েবসাইট নয়। Registration/Login, Referral validation, Admin dashboard, Supabase database, video upload, product management, quiz system এবং security rules এখনো যুক্ত করা হয়নি। এগুলো পরের ধাপে নিরাপদভাবে যুক্ত করতে হবে।

## মোবাইল দিয়ে GitHub-এ নেওয়ার নিয়ম
1. ZIP ফাইলটি Android ফোনে Extract করুন (ZArchiver ব্যবহার করতে পারেন)।
2. GitHub-এ আপনার PNM repository খুলুন।
3. Add file → Upload files নির্বাচন করুন।
4. Extract করা ফোল্ডারের ভেতরের `index.html`, `style.css`, `script.js` এবং `README-BN.md` ফাইলগুলো আপলোড করুন। পুরো ZIP নয়।
5. Commit changes চাপুন।

## Cloudflare Pages
GitHub repository connect করে Cloudflare Pages project তৈরি করুন। এই static starter-এর জন্য:
- Framework preset: None
- Build command: ফাঁকা রাখুন
- Build output directory: `/` (অথবা Cloudflare UI-তে root directory হিসেবে `.`)
- Root-এ `index.html` থাকতে হবে।

Cloudflare-এর বর্তমান UI-তে অপশনগুলোর নাম সামান্য আলাদা হতে পারে।
