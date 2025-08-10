# NCS/EMG Tracker — Full PWA (Vite + React + TypeScript)

This enhanced Progressive Web App includes:
- Add, edit, delete entries.
- Sync (two-way-ish) with Google Sheets via Apps Script web app.
- Filtering by date and location.
- Totals for NCS and EMG (filtered).
- Export filtered data to CSV.
- LocalStorage fallback for offline use.

## How to use

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start dev server:
   ```bash
   npm run dev
   ```

3. Open the shown URL (open on phone if on same network). Use browser -> Add to Home Screen to install PWA.

## Google Sheets integration

1. Create a Google Sheet. Add headers in the first row:
   `Date | Location | NCS Count | EMG Notes`

2. Extensions -> Apps Script -> New Project. Paste the contents of `apps_script_code_full.txt` and save.

3. Deploy -> New deployment -> Select "Web app".
   - Execute as: **Me**
   - Who has access: **Anyone** (or Anyone with link)
4. Copy the Web App URL and paste into the app input "Google Sheets Apps Script URL", then click "Save URL".

## Behaviour notes & limitations
- The Apps Script returns rows with their sheet row number; when creating a new row the script returns the insertedRow number. The app stores sheetRow on items so it can update/delete the correct sheet row.
- Race conditions: if you delete rows on the sheet manually, row numbers shift. Best practice: avoid manual sheet edits while the app is actively used, or re-sync frequently.
- Authentication/security: this simple setup allows public posting to your sheet via the Apps Script URL. For more secure setups use OAuth or verify a token in requests.

## Build for production
```bash
npm run build
```

Deploy the `dist/` folder to Vercel/Netlify/GitHub Pages.

