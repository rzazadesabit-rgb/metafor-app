# Metafor App

Company app for Metafor: tracks MEP project purchases, payments, supplier and employee balances, and checks every purchase price against the project budget. Works on phones (installable) and desktops.

- **Spec:** [Metafor App: feature spec and plan](https://claude.ai/artifact/JQJcJVz6fv5avfCeSzDpKL)
- **Going live:** see [SETUP.md](SETUP.md) (about 20 minutes, free accounts)

## Release 1 (this version)

- Sign-in for each employee; admin and employee roles
- Record a purchase from the phone: supplier, invoice no., photo/PDF, item lines split across projects, VAT included / excluded / none
- Instant budget price check on every item (net price vs. budget unit price, any increase is flagged)
- Payments: company cash, bank transfer, employee's own money, cash deposits and their return, refunds, reimbursements
- Returns as negative-quantity lines (lower project cost and supplier debt)
- Balances: what we owe each supplier and employee, deposits still held
- Projects with budget/offer items (manual or Excel import), budget vs. actual, project document folder
- Employees can't change saved records directly: edits and deletes go to the admin for approval
- Excel export of purchases, payments and balances; one-time import of `Metafor_Expense_Template.xlsx`

## Tech

- React + TypeScript + Vite, installable PWA (`vite-plugin-pwa`)
- Supabase: Postgres with row-level security, auth, file storage (bucket `documents`, path `<project code>/<purchase no>/<file>`)
- Schema and all business rules: `supabase/migrations/`

## Local development

```bash
npm install
npx supabase start          # needs Docker; applies the migrations
cp .env.example .env.local  # put the local API URL and anon key from `npx supabase status`
npm run dev
```

The first user created becomes the admin; everyone after that is an employee (change roles on the Team page).
