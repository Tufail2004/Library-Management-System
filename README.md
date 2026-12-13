# Library Management System

A simple library app: books, members, issue and return with QR scan, fines and reports. Built with HTML, CSS and vanilla JavaScript on the frontend, and Node.js, Express and MongoDB on the backend. Same stack as my Student Management System.

## What it does

- Login and register (admin and librarian)
- Dashboard with book counts and books that need attention
- Books: add, search, edit, delete, QR code for every book
- Members: add, edit, remove, QR member card, their issued books and fines
- Issue & Return: 14 day due date, max 3 books per member, QR scan to issue and return, ₹10 fine for each late day
- Fines & Reports: fines collected and pending, most-issued books, top readers

## Run it on your laptop

1. Start MongoDB on your laptop (or use your Atlas link in the .env file).

2. Backend:
```bash
cd backend
npm install
```

3. Make a `.env` file in the backend folder:
```
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/libraryDB
JWT_SECRET=change_this_secret
```

4. Add sample books and members:
```bash
npm run seed
```

5. Start the backend:
```bash
npm start
```
It runs on http://localhost:5000. Open http://localhost:5000 in the browser and you should see "Library Management System API is running".

6. Frontend: just open `frontend/login.html` in the browser. Register an account first, then login.

## When you deploy it

Change the API_BASE line at the top of `frontend/auth.js` (and the other frontend js files) to your Render backend URL, for example:
```js
var API_BASE = window.API_BASE || "https://your-library-backend.onrender.com/api";
```

## Project structure

```
frontend/   login, register, dashboard, books, members, issue, fines pages
backend/    server.js, config, models, routes, seed.js
```
# Library-Management-System
