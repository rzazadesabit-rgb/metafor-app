# Offline test copy (PC + phone, nothing online)

1. Install **Docker Desktop** and **Node.js (LTS)** once.
2. Open Docker Desktop and wait until it says *Engine running*.
3. Double-click **START-METAFOR.bat**. The first start takes 10–20 minutes (downloads); later starts take under a minute.
4. The app opens at http://localhost:5173. The window shows the address for your phone (same Wi-Fi).
5. Sign in with a test account:
   - admin: `sabit@metafor.test` / `metafor-test`
   - employee: `nadir@metafor.test` / `metafor-test`
6. When done, close the window and double-click **STOP-METAFOR.bat** (frees memory).

Data stays on this PC between starts. To wipe it and start fresh with the sample data: delete the file `.local-db-ready` and start again.

The phone opens the app over plain http, so it can't be "installed" as an app in this mode; use it in the browser. The camera upload still works.
