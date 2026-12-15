# Library Management System

A library app made with HTML, Tailwind CSS, JavaScript, Node.js, Express and MongoDB.

## Run it

1. Start MongoDB on your computer.
2. In `backend`, copy `.env.example` to `.env`.
3. Run `npm install` and then `npm start` in `backend`.
4. Open `frontend/login.html` in your browser and register an account.

The server runs at `http://localhost:5000`.

The app has books, members, issue and return, fines, reports, seat bookings, a waiting list and lockers.

## Deploy

The frontend is plain HTML and JavaScript. It uses the backend URL in `frontend/config.js`; the current default is `https://library-management-system-ojbi.onrender.com/api`. If the backend URL changes, update that value and redeploy the frontend. `LIBRARY_API_URL` can override it only when exposed as a browser `window` variable; a hosting dashboard environment variable is not automatically exposed to this static frontend.

Deploy the `frontend` directory as a static site (for example, on Vercel). In the backend service's environment settings, add:

- `MONGO_URI`: the MongoDB Atlas application connection string (`mongodb+srv://...`).
- `JWT_SECRET`: a long, random secret for signing authentication tokens.
- `FRONTEND_ORIGINS`: the full origin of the deployed frontend, for example `https://your-app.vercel.app`, without a trailing slash. Use commas to separate multiple origins.

Render sets `PORT` automatically. In MongoDB Atlas, add the backend service's outbound IP ranges to the project's **Network Access** IP access list. In Render, find these under the service's **Connect → Outbound** tab.

## Frontend styling (Tailwind CSS)

The frontend uses the [Tailwind CSS v4 CLI](https://tailwindcss.com/docs/installation/tailwind-cli). From `frontend`, run:

```sh
npm ci
npm run build
```

Edit `frontend/styles/style.css` for app components and `frontend/styles/login.css` for login/register components. Shared components use Tailwind `@apply`; you can also add utility classes directly to HTML and JavaScript templates. Both builds scan these templates. Preflight is omitted to retain the existing browser defaults and layout.

Use `npm run watch` while editing app styles, or `npm run watch:login` for authentication styles. Rebuild both with `npm run build` before deploying. The generated `style.css` and `login.css` are committed so the frontend still works as a static site without a CDN or runtime compiler. Do not edit the generated files directly.
