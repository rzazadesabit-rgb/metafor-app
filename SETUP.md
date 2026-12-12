# Putting Metafor App online

Two free accounts: **Supabase** (database, logins, document storage) and **Cloudflare Pages** (hosts the app). About 20 minutes. Do the steps in order.

## 1. Supabase (database)

1. Go to <https://supabase.com>, sign up (you can use "Continue with GitHub"), and click **New project**.
   - Name: `metafor`
   - Database password: generate one and save it somewhere safe
   - Region: **Central EU (Frankfurt)** (closest to Baku)
2. When the project is ready, open **SQL Editor → New query**. Open the file
   [`supabase/migrations/20261213000000_init.sql`](supabase/migrations/20261213000000_init.sql) on GitHub, click **Copy raw file**, paste it into the editor and click **Run**. It should say "Success. No rows returned".
3. Create **your own login first** (the first user becomes the admin):
   **Authentication → Users → Add user → Create new user**, enter your email and a password, tick **Auto Confirm User**.
4. Create a login for each employee the same way. Give them their email and temporary password.
5. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up", so only people you add can get in.
6. **Project Settings → API** (or "API Keys"): copy the **Project URL** and the **anon / publishable key**. You need both in step 2.

## 2. Cloudflare Pages (hosting)

1. Go to <https://dash.cloudflare.com/sign-up> and create a free account.
2. **Workers & Pages → Create → Pages → Connect to Git**, connect GitHub and pick the `metafor-app` repository.
3. Build settings:
   - Framework preset: **Vite** (or "None")
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variables:
     - `VITE_SUPABASE_URL` = the Project URL from Supabase
     - `VITE_SUPABASE_ANON_KEY` = the anon / publishable key from Supabase
4. Click **Save and Deploy**. After a minute you get an address like `https://metafor-app.pages.dev`.
5. Back in Supabase: **Authentication → URL Configuration** → set **Site URL** to that address (needed for "Forgot password" emails).

Every change pushed to GitHub is published automatically.

## 3. Install on phones

Open the address on the phone and sign in.
- **iPhone (Safari):** Share button → **Add to Home Screen**.
- **Android (Chrome):** menu ⋮ → **Install app** / **Add to Home screen**.

## 4. Optional: bring in existing data

Fill `Metafor_Expense_Template.xlsx` (projects, suppliers, budget, purchases, payments) and upload it on the **Import Excel** page (admin only). Add employees in Supabase first, and use their exact names from the Team page, so their payments are matched.

## Good to know about the free plans

- Supabase free projects pause after about a week with no use; daily use by the team keeps it awake. A paused project keeps all data and can be restored from the dashboard. Upgrade to Supabase Pro when the app becomes business-critical.
- Cloudflare Pages free plan allows 500 builds a month, far more than needed.
