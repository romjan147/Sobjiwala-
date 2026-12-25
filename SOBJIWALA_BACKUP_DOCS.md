# সবজিওয়ালা (Sobjiwala) — সম্পূর্ণ প্রজেক্ট ডকুমেন্ট ও ব্যাকআপ গাইড

এই ফাইলে **সবজিওয়ালা** অ্যাপের পুরো কাঠামো, Supabase সেটআপ, Edge Function কোড, URL, ডাটাবেস টেবিল এবং ভবিষ্যতে যেকোনো সময় কাজ আবার শুরু করার ধাপগুলো সংরক্ষিত আছে।

---

## ১. গুরুত্বপূর্ণ লিংক ও প্রজেক্ট তথ্য

- **অ্যাপের নাম:** সবজিওয়ালা (Sobjiwala)
- **শেয়ার করার URL (কাস্টমারদের জন্য):**
  `https://ais-pre-qosnnnsfznngcmlmzfhj2h-695142537534.asia-northeast1.run.app`
- **ডেভেলপমেন্ট / টেস্ট URL:**
  `https://ais-dev-qosnnnsfznngcmlmzfhj2h-695142537534.asia-northeast1.run.app`
- **Supabase Project ID:** `jayslnavxfszzopzihad`
- **Supabase Project URL:** `https://jayslnavxfszzopzihad.supabase.co`
- **Supabase Edge Function Endpoint (ফোন সাইনআপ):**
  `https://jayslnavxfszzopzihad.supabase.co/functions/v1/rapid-endpoint`
- **মূল অ্যাডমিন ইমেইল:** `romjan147@gmail.com`
- **নিরাপত্তা নোট:** ক্লায়েন্ট কোডে শুধুমাত্র পাবলিক `VITE_SUPABASE_PUBLISHABLE_KEY` থাকে (RLS দ্বারা সুরক্ষিত)। কোনো প্রাইভেট `service_role` কী কখনো গিটহাবে বা ফ্রন্টএন্ডে রাখবেন না।

---

## ২. ডাটাবেস কাঠামো (`supabase_schema.sql`)

প্রজেক্টের রুটে থাকা **`supabase_schema.sql`** ফাইলে সম্পূর্ণ PostgreSQL স্কিমা, ট্রিগার, RLS নিরাপত্তা রুল, `GRANT` অনুমতি, Realtime পাবলিকেশন এবং ২০টি নমুনা সবজি আছে:

| টেবিল | কাজ | নিরাপত্তা (RLS) |
|---|---|---|
| `admin_emails` | অনুমোদিত অ্যাডমিন/কর্মচারীর ইমেইল তালিকা | শুধু অ্যাডমিন পরিবর্তন করতে পারবে |
| `profiles` | ইউজারের নাম, ফোন, ইমেইল ও রোল (`customer`/`admin`) | নিজের রোল নিজে বদলানো ব্লক করা (`protect_profile_role`) |
| `addresses` | কাস্টমারের সেভ করা ঠিকানা ও GPS লোকেশন | শুধু মালিক বা অ্যাডমিন পড়তে/বদলাতে পারবে |
| `products` | সবজির তালিকা, ছবি, দাম, গতকালের দাম, স্টক | সবাই পড়তে পারবে, শুধু অ্যাডমিন লিখতে পারবে |
| `price_history` | দামের ইতিহাস | সবাই পড়তে পারবে, শুধু অ্যাডমিন লিখতে পারবে |
| `orders` | অর্ডার ও স্ট্যাটাস (`pending → accepted → on_the_way → delivered`) | কাস্টমার শুধু নিজের অর্ডার দেখবে; **গৃহীত (`accepted`) হওয়ার পর আর বাতিল করতে পারবে না** (`protect_order_updates`) |
| `settings` | দোকান খোলা/বন্ধ, ফোন, হোয়াটসঅ্যাপ, ডেলিভারি চার্জ, স্লট | সবাই পড়তে পারবে, শুধু অ্যাডমিন বদলাতে পারবে |

### `GRANT` অনুমতি (কোনো টেবিলে `42501 permission denied` এলে)
`supabase_schema.sql` ফাইলের ভেতরে নিচের `GRANT` অংশটি রাখা আছে:

```sql
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on table
  public.admin_emails,
  public.profiles,
  public.addresses,
  public.products,
  public.price_history,
  public.orders,
  public.settings
to authenticated, service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, anon, service_role;
```

---

## ৩. Supabase Authentication সেটিংস

1. **Phone Provider:** `Authentication → Providers → Phone` → **Enabled** (SMS OTP ছাড়াই `signInWithPassword({ phone, password })` ব্যবহারের জন্য)।
2. **Email Provider (অ্যাডমিন লগইনের জন্য):** `Authentication → Providers → Email` → **Enabled**। মূল অ্যাডমিন `romjan147@gmail.com` অ্যাকাউন্টটি **Authentication → Users** থেকে **Auto Confirm User** দিয়ে তৈরি করা আছে।
3. **Google Provider (ঐচ্ছিক):** গুগল বাটন চালু করতে `Authentication → Providers → Google`-এ Google OAuth Client ID ও Secret যোগ করে অন করতে হবে।
4. **URL Configuration:**
   - **Site URL:** `https://ais-pre-qosnnnsfznngcmlmzfhj2h-695142537534.asia-northeast1.run.app`
   - **Redirect URLs:** উপরের শেয়ার ও ডেভেলপমেন্ট দুটি URL-ই যোগ করে রাখুন।
5. **Edge Function (`rapid-endpoint`):**
   - Display Name: `Phone_signup`
   - Endpoint URL: `https://jayslnavxfszzopzihad.supabase.co/functions/v1/rapid-endpoint`
   - **Verify JWT with legacy secret:** **OFF** (যাতে নতুন কাস্টমার লগইন ছাড়াই সাইনআপ করতে পারে)

### Edge Function কোড ব্যাকআপ (`rapid-endpoint`)

```ts
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { name, phone, password } = await req.json();
    const cleanName = String(name ?? '').trim();
    const digits = String(phone ?? '').replace(/\D/g, '');
    const pass = String(password ?? '');

    if (cleanName.length < 2) {
      return new Response(JSON.stringify({ error: 'আপনার নাম লিখুন' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (digits.length < 10 || digits.length > 13) {
      return new Response(JSON.stringify({ error: 'সঠিক মোবাইল নম্বর দিন' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (pass.length < 6) {
      return new Response(JSON.stringify({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const e164Phone = digits.startsWith('880')
      ? `+${digits}`
      : digits.startsWith('0')
      ? `+88${digits}`
      : `+880${digits}`;

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      phone: e164Phone,
      password: pass,
      phone_confirm: true,
      user_metadata: { name: cleanName, phone: digits },
    });

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true, id: data.user.id, phone: e164Phone }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
```

---

## ৪. কোড ফাইল তালিকা (প্রজেক্ট ম্যাপ)

### মূল কনফিগ ও ডাটাবেস
- `index.html` — বাংলা টাইটেল, মেটা ট্যাগ ও Hind Siliguri / Noto Sans Bengali ফন্ট
- `metadata.json` — অ্যাপের নাম, বিবরণ ও `geolocation` অনুমতি
- `package.json` — ডিপেন্ডেন্সি (`react`, `vite`, `tailwindcss`, `@supabase/supabase-js`, `leaflet`, `lucide-react`)
- `supabase_schema.sql` — সম্পূর্ণ PostgreSQL স্কিমা, RLS, ট্রিগার, GRANT ও ২০টি নমুনা সবজি
- `.env.example` — এনভায়রনমেন্ট ভেরিয়েবল টেমপ্লেট (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`)

### লগইন ও কোর সার্ভিস
- `src/App.tsx` — রোল-ভিত্তিক রাউটার (কাস্টমার / অ্যাডমিন / পাসওয়ার্ড রিকভারি)
- `src/lib/supabase.ts` — Supabase ক্লায়েন্ট, এরর ডিটেকশন, `GRANT` ফিক্স SQL ও রো-ম্যাপার
- `src/context/AuthContext.tsx` — ফোন সাইনআপ (`rapid-endpoint`), ফোন/ইমেইল লগইন, অ্যাডমিন লগইন ও পাসওয়ার্ড রিসেট
- `src/components/AuthScreen.tsx` — কাস্টমার (নাম + মোবাইল + পাসওয়ার্ড), অ্যাডমিন (ইমেইল + পাসওয়ার্ড) ও রিসেট স্ক্রিন
- `src/types/index.ts` — টাইপ ডেফিনিশন ও ডিফল্ট সেটিংস
- `src/utils/bengali.ts` — বাংলা সংখ্যা, টাকা, পরিমাণ, তারিখ, E.164 ফোন ফরম্যাটার, WhatsApp/Maps লিংক, ইমেজ কম্প্রেশন ও অর্ডার অ্যালার্ট সাউন্ড

### কাস্টমার অ্যাপ (`src/components/customer/`)
- `CustomerApp.tsx` — হোম সবজির তালিকা, সার্চ, ক্যাটাগরি ফিল্টার, রিয়েল-টাইম দাম/স্টক ও নিচের ৪টি ট্যাব
- `TodayPriceTable.tsx` — আজকের দাম টেবিল ও শেষ আপডেটের সময়
- `QtyPickerSheet.tsx` — পরিমাণ বাছাইয়ের বটম শিট (২৫০ গ্রাম–৫ কেজি ও কাস্টম)
- `CartCheckoutView.tsx` — কার্ট, ফ্রি/পেইড ডেলিভারি, সময় স্লট, GPS/ম্যাপ পিন ও পেমেন্ট অপশন
- `CustomerOrdersView.tsx` — অর্ডার ট্র্যাকিং, পেন্ডিং অবস্থায় বাতিল, রি-অর্ডার, কল ও হোয়াটসঅ্যাপ
- `CustomerProfileView.tsx` — প্রোফাইল ও সেভ করা ঠিকানা CRUD

### অ্যাডমিন / দোকানদার প্যানেল (`src/components/admin/`)
- `AdminApp.tsx` — আজকের সারসংক্ষেপ KPI, দোকান খোলা/বন্ধ সুইচ, `42501 GRANT` রিকভারি ব্যানার ও ৪টি বড় কার্ড
- `AdminOrdersView.tsx` — নতুন অর্ডার ফিল্টার, সাউন্ড অ্যালার্ট, রিমাইন্ডার, ম্যাপ, স্টক কমানোসহ গ্রহণ/বাতিল ও প্যাকিং লিস্ট
- `AdminPricingView.tsx` — বাল্ক দাম ও স্টক পরিবর্তন, গতকালের দামের তুলনা, কপি অপশন ও একসাথে সেভ
- `AdminProductsView.tsx` — সবজি যোগ/এডিট/লুকানো/ডিলিট, ছবি আপলোড ও ২০টি নমুনা সবজি সিড বাটন
- `AdminSettingsReportsView.tsx` — দোকানের সেটিংস, কর্মচারী অ্যাডমিন যোগ ও বিক্রির রিপোর্ট

### শেয়ার্ড কম্পোনেন্ট ও অ্যাসেট
- `src/components/LocationMap.tsx` — Leaflet / OpenStreetMap ইন্টারেক্টিভ ম্যাপ
- `src/components/VegVisual.tsx` — সবজির ছবি ও কাস্টম SVG ইলাস্ট্রেশন
- `src/components/Toast.tsx` — নোটিফিকেশন টোস্ট
- `src/components/ErrorBoundary.tsx` — ক্র্যাশ-প্রতিরোধী এরর বাউন্ডারি
- `src/data/seedProducts.ts` — ২০টি নমুনা সবজির তালিকা ও হিরো ব্যানার রেফারেন্স
- `src/assets/images/` — ৬টি জেনারেটেড সবজির ছবি (আলু, পেঁয়াজ, টমেটো, বেগুন, পালং শাক ও ব্যানার)

---

## ৫. ভবিষ্যতে ডাটা ও কোড নিরাপদ রাখার উপায়

1. **কোড ব্যাকআপ (সবচেয়ে নিরাপদ):** নিচের **GitHub** বাটনে ক্লিক করে পুরো প্রজেক্টটি আপনার নিজের একটি **Private GitHub Repository**-তে পুশ করে রাখুন।
2. **ডাটাবেস ব্যাকআপ (কাস্টমার, অর্ডার ও সবজির ডাটা):**
   - আপনার সব আসল ডাটা **Supabase**-এ সংরক্ষিত আছে—অ্যাপের কোড পরিবর্তন হলেও Supabase-এর ডাটা মুছে যায় না।
   - অতিরিক্ত নিরাপত্তার জন্য মাঝে মাঝে **Supabase Dashboard → Database → Backups** অথবা **Table Editor → Export CSV** থেকে `products`, `orders`, `profiles`, `addresses`, `settings` টেবিলগুলো ডাউনলোড করে রাখুন।
3. **ভবিষ্যতে কাস্টমারের পাসওয়ার্ড রিসেট (মোবাইল অ্যাকাউন্ট):**
   Supabase SQL Editor-এ চালান:
   ```sql
   update auth.users
   set encrypted_password = crypt('নতুনপাসওয়ার্ড১২৩', gen_salt('bf'))
   where phone = '+8801986544147';
   ```
   *(নোট: `+880` সহ সঠিক মোবাইল নম্বর দেবেন।)*

---

## ৬. নতুন যুক্ত হওয়া ফিচারসমূহ (সর্বশেষ আপডেট)

- [x] **৩টি আলাদা স্ট্যান্ডঅ্যালোন অ্যাপ (একই কোডবেস ও Supabase):**
  - কাস্টমার অ্যাপ: `/customer` (`manifest.json`, `customer/index.html`)
  - রাইডার অ্যাপ: `/rider` (`manifest-rider.json`, `rider/index.html`)
  - অ্যাডমিন অ্যাপ: `/admin` (`manifest-admin.json`, `admin/index.html`)
- [x] **থার্মাল ক্যাশ মেমো প্রিন্ট (`ThermalMemoModal.tsx`):** অর্ডার এক্সেপ্ট করার সাথে সাথে ও অর্ডার ডিটেইলস থেকে ৫৮mm/৮০mm ব্লুটুথ থার্মাল প্রিন্টারের উপযোগী ক্যাশ মেমো প্রিন্ট।
- [x] **QR কোড শেয়ার হাব (`AppShareQRHub.tsx`):** অফলাইনেই QR কোড তৈরি, ডাউনলোডযোগ্য কাস্টমার পোস্টার PNG ও প্রিন্ট অপশন।
- [x] **ডিসকাউন্ট সিস্টেম (`store_config`):** অ্যাডমিন থেকে গ্লোবাল ON/OFF মাস্টার সুইচ ও প্রতিটি পণ্যে আলাদাভাবে `%` বা `৳` ছাড় সেট করার সুবিধা (`src/utils/pricing.ts`)।
- [x] **কম্বো প্যাকেজ সেকশন (`combos`, `AdminCombosView.tsx`):** কাস্টমার হোম পেজে লম্বালম্বি ৪টি কম্বো (`ফ্যামিলি কম্বো`, `ব্যাচেলর কম্বো`, `ডিসকাউন্ট কম্বো`, `রেডি টু কুক কম্বো`), অ্যাডমিন থেকে নাম/বিবরণ/অফার দাম/ভিজিবিলিটি/পণ্য সম্পাদনা ও ১-ট্যাপে কার্টে যোগ।
- [x] **দোকান বন্ধ / অগ্রিম অর্ডার সিস্টেম:** দোকান বন্ধ থাকলে সার্চ বারের ঠিক নিচে অ্যাডমিন-কাস্টমাইজযোগ্য লাল সতর্কবার্তা এবং চেকআউটে হ্যাঁ/না কনফার্মেশন পপ-আপসহ `[অগ্রিম অর্ডার]` ট্যাগ।
- [x] **কাস্টমার অর্ডার কনফার্মেশন নোটিফিকেশন:** অ্যাডমিন অর্ডার কনফার্ম করলে সাউন্ড, ইন-অ্যাপ টোস্ট ও পুশ নোটিফিকেশন; কাস্টমার প্রোফাইল ও বেল শিটে ডিফল্ট-ON টগল (`sobjiwala_customer_notif_enabled`)।
- [x] **কেজি / পিস ইউনিট নির্বাচন:** অ্যাডমিন ফর্মে স্পষ্ট কেজি (KG) / পিস (Piece) বাটন এবং কাস্টমার QtyPickerSheet-এ `২৫০ গ্রাম–৫ কেজি` ও `১–৫ পিস` প্রিসেট।
- [x] **রাইডার ক্যাশ হ্যান্ডওভার হিসাব (`rider_cash_handovers`) ও লয়্যালটি পয়েন্ট সিস্টেম**।
- [x] **#৬ ডেলিভারি সময়ের পছন্দ / আর্জেন্সি সিস্টেম:** চেকআউটে `১ ঘণ্টার মধ্যে লাগবে`, `২ ঘণ্টার মধ্যে লাগবে`, `আপনারা যখন খুশি তখন দিতে পারেন` এবং কাস্টম সময় লেখার সুবিধা; অ্যাডমিন অর্ডার লিস্ট ও ডিটেইলসে স্পষ্টভাবে প্রদর্শিত।
- [x] **#৭ ডাইনামিক ডেলিভারি মোড ও চার্জ (`delivery_modes`):** অ্যাডমিন থেকে প্রতিটি ডেলিভারি মোডের নাম, চার্জ, ফ্রি-থ্রেশহোল্ড, চালু/বন্ধ টগল, নতুন কাস্টম মোড যোগ ও ডিলিট করার সুবিধা; চেকআউটে চার্জ ও মোট বিল স্বয়ংক্রিয়ভাবে আপডেট হয়।
- [x] **#৮ শর্তাবলী ও নীতিমালা (`policies`, `AdminPoliciesView.tsx`, `PoliciesModal.tsx`):** ৪টি নীতি (`terms`, `privacy`, `refund`, `delivery`) বাংলা ও ইংরেজিতে অ্যাডমিন থেকে যেকোনো সময় আপডেট করা যায় (`সর্বশেষ আপডেট` তারিখসহ); কাস্টমার হোম ফুটার, চেকআউট ফুটার ও প্রোফাইলে দৃশ্যমান।
- [x] **#৯ ডিসকাউন্ট শিডিউল টাইমার ও অটো-নোটিফিকেশন:** অ্যাডমিন থেকে শুরু ও শেষের তারিখ-সময় (`discountStartAt`, `discountEndAt`) এবং ১-ট্যাপ `"রিমাইন্ডার পাঠান"` (`discountReminderVersion`); কাস্টমার অ্যাপের সব ট্যাবে হেডারের নিচে লাইভ কাউন্টডাউন বার ও ডুপ্লিকেট-মুক্ত নোটিফিকেশন।
- [x] **#১০ অ্যাডমিন ব্রডকাস্ট পপ-আপ (`promo.ctaLabel`):** পপ-আপের বাটনের লেখা অ্যাডমিন থেকে এডিট ও লাইভ প্রিভিউ; `seenPromoVersion` মেনে প্রদর্শন ও বন্ধ করলে সাথে সাথে হাইড।
- [x] **#১১ এলাকা-ভিত্তিক কাস্টমার গ্রুপ ও টার্গেটেড ডিসকাউন্ট (`areas`, `AdminAreasView.tsx`):** এলাকা CRUD, প্রতি এলাকায় আলাদা ডিসকাউন্ট ON/OFF, আনঅ্যাসাইনড কাস্টমার ডিসকাউন্ট টগল, ঠিকানা দেখে অটো-গ্রুপিং ও ম্যানুয়াল অ্যাসাইনমেন্ট।
- [x] **ঠিকানা ডুপ্লিকেট প্রতিরোধ ও সর্বোচ্চ ৩টি সেভ লিমিট:** `normalizeAddressText` ও `findDuplicateAddress` দিয়ে একই ঠিকানা বারবার সেভ হওয়া বন্ধ (`"এই ঠিকানাটি ইতিমধ্যেই সেভ করা আছে"` টোস্ট), প্রোফাইলে এডিট বাটন ও সর্বোচ্চ ৩টি ঠিকানা লিমিট (`MAX_SAVED_ADDRESSES = 3`), এবং ঐচ্ছিক ডাটাবেস-স্তরের সুরক্ষার জন্য `/supabase_phase2_address_guard.sql`।

### `settings` টেবিলে ব্যবহৃত অতিরিক্ত কনফিগ কীসমূহ (কোনো ধ্বংসাত্মক SQL মাইগ্রেশন ছাড়াই কাজ করে)
- `id = 'shop'` — মূল দোকানের সেটিংস (খোলা/বন্ধ, ফোন, হোয়াটসঅ্যাপ, ডেলিভারি চার্জ ও স্লট)
- `id = 'promo'` — বিজ্ঞাপন ও অফার ব্যানার (`ctaLabel` সহ)
- `id = 'loyalty'` — লয়্যালটি পয়েন্ট মেটাডাটা ফলোব্যাক
- `id = 'store_config'` — `delivery_slots[0]` JSON-এ `{ discountEnabled, shopClosedNotice, productDiscounts, discountStartAt, discountEndAt, discountReminderVersion }`
- `id = 'combos'` — `delivery_slots[0]` JSON-এ `{ combos: [...] }`
- `id = 'delivery_modes'` — `delivery_slots[0]` JSON-এ ডাইনামিক ডেলিভারি মোড ও চার্জ তালিকা
- `id = 'policies'` — `delivery_slots[0]` JSON-এ ৪টি নীতিমালা (`terms`, `privacy`, `refund`, `delivery`)
- `id = 'areas'` — `delivery_slots[0]` JSON-এ এলাকা তালিকা, প্রতি এলাকার ডিসকাউন্ট সেটিংস ও কাস্টমার অ্যাসাইনমেন্ট

### ঐচ্ছিক ডাটাবেস-স্তরের ঠিকানা গার্ড (`supabase_phase2_address_guard.sql`)
- Supabase SQL Editor-এ `/supabase_phase2_address_guard.sql` রান করলে `public.addresses` টেবিলে `normalized_address` কলাম, অটো-নরমালাইজ ট্রিগার ও `(user_id, normalized_address)` ইউনিক ইনডেক্স যুক্ত হবে।

### রেফার ও আয় সিস্টেম (`supabase_phase3_referral_migration.sql`)
- **ডাটাবেস টেবিল ও নিরাপত্তা:** `public.referral_settings` ও `public.referrals` টেবিল, `public.profiles`-এ `referral_code`, `referred_by`, `referral_device_id`, `referral_hidden` কলাম, RLS পলিসি ও অটো-লয়্যালটি পয়েন্ট ট্রিগার (`trg_referral_on_order_status`)।
- **সুরক্ষা লজিক:** শুধু সাইনআপ বা ক্লিকে পয়েন্ট যোগ হয় না; প্রথম অর্ডার `delivered` হলে এবং `subtotal >= min_order_amount` হলেই পয়েন্ট লয়্যালটি ওয়ালেটে যোগ হয়। একই ফোন নম্বর, একই ডিভাইস ও সেলফ-রেফারেল ব্লক করা হয়।
- **কাস্টমার প্যানেল (`CustomerReferView.tsx`):** ইউনিক কোড/লিংক, কপি, WhatsApp/Messenger শেয়ার, ডাইনামিক শর্তাবলী ও রেফারেল হিস্ট্রি (`Pending` / `Rewarded` / `Rejected`)।
- **অ্যাডমিন প্যানেল (`AdminReferralsView.tsx`):** রেফারেল চালু/বন্ধ, গ্লোবাল ও কাস্টমারভিত্তিক ভিজিবল/ইনভিজিবল টগল, রেফারকারী ও নতুন কাস্টমারের পয়েন্ট সেটিংস, ন্যূনতম অর্ডার ভ্যালু, রেফারেল লগ ও ম্যানুয়াল Approve/Reject।

---

## ৭. এক ফোনে ৩টি অ্যাপ আলাদাভাবে ইনস্টল করার স্থায়ী সমাধান (GitHub + Vercel/Netlify + PWABuilder)

একই ডোমেইনে Android Chrome কখনো কখনো WebAPK ক্যাশ করে "এই অ্যাপটি ইনস্টল করা আছে" দেখায়। এর **১০০% স্থায়ী ও সহজ সমাধান**:

1. **GitHub-এ সেভ করুন:** নিচের **GitHub** বাটনে ক্লিক করে এই প্রজেক্টটি আপনার একটি GitHub Repository-তে পুশ করুন।
2. **৩টি আলাদা ফ্রি লিংক (Vercel বা Netlify):**
   - একই GitHub repo দিয়ে Vercel/Netlify-তে ৩টি ছোট প্রজেক্ট তৈরি করুন (অথবা ৩টি কাস্টম সাবডোমেইন ব্যবহার করুন):
     - কাস্টমার: `customer.yourdomain.com` (বা `sobjiwala-customer.vercel.app`)
     - রাইডার: `rider.yourdomain.com` (বা `sobjiwala-rider.vercel.app`)
     - অ্যাডমিন: `admin.yourdomain.com` (বা `sobjiwala-admin.vercel.app`)
   - ৩টিতেই একই `VITE_SUPABASE_URL` ও `VITE_SUPABASE_PUBLISHABLE_KEY` দিন। এতে ভবিষ্যতে শুধু **একবার GitHub আপডেট করলেই ৩টি অ্যাপই অটো আপডেট হয়ে যাবে!**
3. **Android APK বানান (PWABuilder.com দিয়ে):**
   - [https://www.pwabuilder.com](https://www.pwabuilder.com) সাইটে যান।
   - একে একে ৩টি আলাদা লিংক বসিয়ে **Package for Stores → Android (APK)** ডাউনলোড করুন।
   - প্রতিটি APK-এর আলাদা ডোমেইন/প্যাকেজ নাম থাকবে, তাই **একই ফোনে ৩টি অ্যাপই আলাদা আলাদা আইকনে নির্বিঘ্নে ইনস্টল থাকবে!**

---

## ৮. পরবর্তীতে কাজ শুরু করার জন্য প্রস্তাবিত ধাপসমূহ

- [ ] **Google Login চালু করা:** Supabase Dashboard-এ Google OAuth Client ID ও Secret যুক্ত করা
- [ ] **পাসওয়ার্ড রিসেট টুল (অ্যাডমিন প্যানেল):** দোকানদার যেন অ্যাপ থেকেই কাস্টমারের পাসওয়ার্ড রিসেট করে দিতে পারেন
- [ ] **বিকাশ / নগদ পেমেন্ট নম্বর ও ট্রানজেকশন আইডি** যুক্ত করা

