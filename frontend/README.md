# GoatEV frontend

Next.js 16 + TypeScript. The Scenario Builder: rebuild a hand on the table,
ask the coach, see the verdict, the math and the explanation.

```powershell
npm install
npm run dev        # http://localhost:3000
```

The coach answers come from the GoatEV API (see `../api`), which must be running
on http://localhost:8000. To point at a different server, set
`NEXT_PUBLIC_API_URL` in `frontend/.env.local`.

| Folder | What's in it |
|---|---|
| `src/app/` | `page.tsx` (the Scenario Builder screen), `layout.tsx` (fonts), `globals.css` (design tokens + styles) |
| `src/components/` | `PokerTable`, `PlayingCard`, `CardPicker`, `HandForm`, `CoachPanel` |
| `src/lib/` | `api.ts` (calls the API), `cards.ts` (card names and suit shapes), `format.ts` (BB / chips) |
