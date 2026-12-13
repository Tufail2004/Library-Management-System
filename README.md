# Library Management System

A library app made with HTML, CSS, JavaScript, Node.js, Express and MongoDB.

## Run it

1. Start MongoDB on your computer.
2. In `backend`, copy `.env.example` to `.env`.
3. Run `npm install` and then `npm start` in `backend`.
4. Open `frontend/login.html` in your browser and register an account.

The server runs at `http://localhost:5000`.

The app has books, members, issue and return, fines, reports, seat bookings, a waiting list and lockers.

## Deploy on Vercel

Create two Vercel projects from this repository. Set one Root Directory to `frontend` and the other to `backend`.

In the backend project, add `MONGO_URI`, `JWT_SECRET`, and `FRONTEND_ORIGINS` in Vercel's environment settings. `FRONTEND_ORIGINS` should contain the full deployed frontend origin, such as `https://your-app.vercel.app`. Add `http://localhost:5500` too if you use that address for local development.

In the frontend project's settings, add `LIBRARY_API_URL` with the backend URL followed by `/api`, such as `https://your-api.vercel.app/api`. The local default is `http://localhost:5000/api`.
