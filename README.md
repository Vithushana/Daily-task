# Daily Balance

A responsive habit tracker with a React/TypeScript frontend, Express API, and local SQLite database. Habit check-ins, streaks, calendar history, and preferences are stored locally; this single-user MVP does not include accounts or cloud sync.

## Requirements

- Node.js 22.5 or later (uses the built-in `node:sqlite` module)

## Development

Install dependencies with `npm install`. Run these in separate terminals:

```sh
npm run dev:api
npm run dev
```

The Vite development server proxies `/api` requests to the local Express API. Run `npm test` for API tests and `npm run build` for a production build.

## Production

```sh
npm run build
npm start
```

The server serves the built frontend and API on `http://127.0.0.1:3000`. SQLite data is stored in `.data/daily-balance.sqlite` by default. Set `DAILY_BALANCE_DB` to use another database file, or `PORT` to change the server port.

The first run seeds four example habits. You can create, edit, complete, and delete habits; review weekly progress and calendar history; and save your name and reminder preference in Settings.
