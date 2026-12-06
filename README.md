# FFWS 2026 — Teams, Players, Standings + Admin

A trimmed-down version of the old site. Public pages: **Standings**, **Teams** (+ team page),
**Players** (+ player page, MVP cards). Plus the **admin console** at `/admin`.
No visitor accounts, no sign-up, no Google login, no fantasy, predictions, schedule or news.

## Run it

**Backend** (Go + Postgres)
```
cd backend
cp .env.example .env     # fill in DB_*, JWT_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD
go run .
```

**Frontend** (Next.js)
```
cd frontend
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=http://localhost:8080/api/v1
# copy your old project's public/ folder here (logo, team logos, characters, cards, weapons)
npm install
npm run dev
```

## Admin
Open `/admin` (it sends you to `/admin/login`). The login is the `ADMIN_USERNAME` /
`ADMIN_PASSWORD` from the backend `.env`. The admin link in the navbar only appears after
you sign in. Admin tabs: Room results, Fights, Tactical tracking, Player weapons,
Player characters.

## Notes
- Your existing database works as is. Old tables (users, fantasy, predictions...) are simply
  no longer used; nothing is dropped.
- The old `users` table is no longer used for login: the admin comes from the env vars.
- `public/` was not in the zips you sent, so copy it from the old project.
