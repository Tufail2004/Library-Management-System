const mongoose = require("mongoose");
require("dotenv").config();
const Book = require("./models/Book");
const Member = require("./models/Member");
const Issue = require("./models/Issue");

const books = [
  {
    title: "Atomic Habits",
    author: "James Clear",
    isbn: "9781847941831",
    category: "Self-help",
    totalCopies: 4,
    availableCopies: 4,
    coverColour: "#2E4A3B",
  },
  {
    title: "Wings of Fire",
    author: "A. P. J. Abdul Kalam",
    isbn: "9788173711466",
    category: "Biography",
    totalCopies: 3,
    availableCopies: 3,
    coverColour: "#C2A059",
  },
  {
    title: "The Alchemist",
    author: "Paulo Coelho",
    isbn: "9788172234980",
    category: "Fiction",
    totalCopies: 5,
    availableCopies: 5,
    coverColour: "#7A6A53",
  },
  {
    title: "Rich Dad Poor Dad",
    author: "Robert Kiyosaki",
    isbn: "9781612680194",
    category: "Finance",
    totalCopies: 3,
    availableCopies: 3,
    coverColour: "#5B6B7A",
  },
  {
    title: "Think and Grow Rich",
    author: "Napoleon Hill",
    isbn: "9788194790839",
    category: "Self-help",
    totalCopies: 2,
    availableCopies: 2,
    coverColour: "#A4442F",
  },
  {
    title: "The Power of Habit",
    author: "Charles Duhigg",
    isbn: "9781847946249",
    category: "Self-help",
    totalCopies: 3,
    availableCopies: 3,
    coverColour: "#2E4A3B",
  },
  {
    title: "A Brief History of Time",
    author: "Stephen Hawking",
    isbn: "9780553380163",
    category: "Science",
    totalCopies: 2,
    availableCopies: 2,
    coverColour: "#5B6B7A",
  },
  {
    title: "The Discovery of India",
    author: "Jawaharlal Nehru",
    isbn: "9780143031031",
    category: "History",
    totalCopies: 2,
    availableCopies: 2,
    coverColour: "#7A6A53",
  },
  {
    title: "Ikigai",
    author: "Hector Garcia",
    isbn: "9781786330895",
    category: "Self-help",
    totalCopies: 4,
    availableCopies: 4,
    coverColour: "#C2A059",
  },
  {
    title: "Sapiens",
    author: "Yuval Noah Harari",
    isbn: "9780099590088",
    category: "History",
    totalCopies: 3,
    availableCopies: 3,
    coverColour: "#2E4A3B",
  },
  {
    title: "The Guide",
    author: "R. K. Narayan",
    isbn: "9780143065490",
    category: "Fiction",
    totalCopies: 2,
    availableCopies: 2,
    coverColour: "#A4442F",
  },
  {
    title: "Let Us C",
    author: "Yashavant Kanetkar",
    isbn: "9789389845659",
    category: "Programming",
    totalCopies: 6,
    availableCopies: 6,
    coverColour: "#5B6B7A",
  },
];

const members = [
  { name: "Aarav Sharma", memberId: "LIB-101", email: "aarav@example.com", phone: "9876500001" },
  { name: "Priya Verma", memberId: "LIB-102", email: "priya@example.com", phone: "9876500002" },
  { name: "Rohan Gupta", memberId: "LIB-103", email: "rohan@example.com", phone: "9876500003" },
  { name: "Sneha Patel", memberId: "LIB-104", email: "sneha@example.com", phone: "9876500004" },
  { name: "Amit Kumar", memberId: "LIB-105", email: "amit@example.com", phone: "9876500005" },
];

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}
function daysFromNow(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
}

async function seed() {
  if (!/^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/library_demo$/.test(process.env.MONGO_URI || ""))
    throw Error();
  await mongoose.connect(process.env.MONGO_URI);
  if ((await Book.exists({})) || (await Member.exists({})) || (await Issue.exists({}))) throw Error();

  const savedBooks = await Book.insertMany(books);
  const savedMembers = await Member.insertMany(members);

  const byTitle = {};
  savedBooks.forEach(function (b) {
    byTitle[b.title] = b;
  });
  const byId = {};
  savedMembers.forEach(function (m) {
    byId[m.memberId] = m;
  });

  // 2 books out, 1 overdue, 1 returned with a fine
  const issues = [
    {
      book: byTitle["Atomic Habits"]._id,
      member: byId["LIB-101"]._id,
      bookTitle: "Atomic Habits",
      bookIsbn: byTitle["Atomic Habits"].isbn,
      memberName: "Aarav Sharma",
      memberId: "LIB-101",
      issueDate: daysAgo(3),
      dueDate: daysFromNow(21),
      status: "active",
      fine: 0,
    },
    {
      book: byTitle["The Alchemist"]._id,
      member: byId["LIB-102"]._id,
      bookTitle: "The Alchemist",
      bookIsbn: byTitle["The Alchemist"].isbn,
      memberName: "Priya Verma",
      memberId: "LIB-102",
      issueDate: daysAgo(5),
      dueDate: daysFromNow(19),
      status: "active",
      fine: 0,
    },
    {
      book: byTitle["Wings of Fire"]._id,
      member: byId["LIB-103"]._id,
      bookTitle: "Wings of Fire",
      bookIsbn: byTitle["Wings of Fire"].isbn,
      memberName: "Rohan Gupta",
      memberId: "LIB-103",
      issueDate: daysAgo(30),
      dueDate: daysAgo(6),
      status: "overdue",
      fine: 60,
    },
    {
      book: byTitle["Ikigai"]._id,
      member: byId["LIB-104"]._id,
      bookTitle: "Ikigai",
      bookIsbn: byTitle["Ikigai"].isbn,
      memberName: "Sneha Patel",
      memberId: "LIB-104",
      issueDate: daysAgo(40),
      dueDate: daysAgo(16),
      returnDate: daysAgo(14),
      status: "returned",
      fine: 20,
    },
  ];
  await Issue.insertMany(issues);

  // take one copy off each book that is out right now
  for (const title of ["Atomic Habits", "The Alchemist", "Wings of Fire"]) {
    const book = byTitle[title];
    book.availableCopies = book.availableCopies - 1;
    await book.save();
  }

  console.log(
    "Seed done: " +
      books.length +
      " books, " +
      members.length +
      " members, " +
      issues.length +
      " issues"
  );
  process.exit(0);
}

seed().catch(function (err) {
  console.error("Use an empty local library_demo database.");
  process.exit(1);
});
