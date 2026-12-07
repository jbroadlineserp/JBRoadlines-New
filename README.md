# 🚛 JB Roadlines ERP

**Full-stack MERN Transport & Logistics Management System**

A complete ERP application for managing fleet operations, trips, customer relationships, driver management, GST-compliant invoicing, and financial tracking — built for transport/logistics businesses in India.

---

## 📑 Table of Contents

- [Features & Modules](#-features--modules)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [Prerequisites](#-prerequisites)
- [Local Development Setup](#-local-development-setup)
- [Environment Variables](#-environment-variables)
- [API Reference](#-api-reference)
- [Available Scripts](#-available-scripts)
- [Database Seeding](#-database-seeding)
- [Security](#-security)

---

## 🧩 Features & Modules

### 🔐 Authentication & User Management
- JWT-based login/registration with role-based access (Admin, SuperAdmin, Manager, Accountant, Dispatcher)
- Forgot/reset password flow via email
- Profile management, password change

### 📊 Dashboard
- Real-time KPIs: Total Revenue, Active Trips, Fleet Status, Outstanding Payments
- Revenue vs Expenses AreaChart (12-month trend)
- Trip status distribution PieChart
- Recent activity feed, vehicle utilization

### 🚛 Fleet Management
- Vehicle CRUD with document tracking (Insurance, RC, Fitness, PUC)
- Document expiry alerts with color-coded badges (green/yellow/orange/red)
- Vehicle assignment to drivers, trip history per vehicle
- Maintenance tracking

### 🗺️ Trip Management
- Full trip lifecycle: Scheduled → Loading → In Transit → Unloading → Completed / Cancelled
- 4-step trip creation wizard (Vehicle/Driver selection, Route, Cargo, Freight)
- Status timeline with action buttons per stage
- Trip expense tracking (Fuel, Toll, Maintenance, Driver Allowance)
- Freight breakdown: amount, advance, balance due

### 👥 Customer CRM
- Customer list with search (by name, phone, GST), category filters
- Customer detail page with 5 tabs: **Profile**, **Trip History**, **Invoices**, **Ledger**, **Statement**
- GSTIN validation (15-char format + state code + checksum verification)
- Credit limit tracking, outstanding balance badge
- Account statement generation for date range

### 🧑‍✈️ Driver Management
- Driver card grid with photo, license expiry, assigned vehicle, status
- License expiry alerts (30-day warning, color-coded badges)
- Driver detail with 4 tabs: **Profile**, **Assigned Vehicle**, **Trip History**, **Earnings**
- Monthly earnings BarChart, total paid vs outstanding
- Document upload support (License front/back, Aadhaar)

### 💰 Finance & Ledger
- **Finance Dashboard** — 4 sub-tabs: Overview, Invoices, Expenses, Ledger
- Revenue KPIs, cashflow AreaChart (Revenue vs Expenses per month)
- Top 5 customers horizontal BarChart, expense breakdown Donut chart
- **Ledger** — customer-wise ledger with running balance, date/type filters, journal entry posting, Excel export
- **Profit & Loss** report with date range
- **Expenses** — category summary cards (Fuel/Toll/Maintenance/Grand Total), monthly trend BarChart, expense CRUD with GST toggle

### 🧾 GST Invoicing
- Invoice generation from completed trips (auto-populates from trip data)
- SAC-coded line items, CGST+SGST / IGST with RCM support
- Print-ready invoice preview with company letterhead, GSTIN/PAN
- **Amount in words** (Indian numbering — Crore/Lakh/Thousand)
- Bank details section, payment history, WhatsApp share link
- PDF download, Record Payment modal, Mark as Paid
- Outstanding summary bar (Total + Sent/Partial/Overdue breakdown)

### 🔔 Alerts & Notifications
- Expiry alert banner on every page (documents expiring within 30 days)
- Alerts modal grouped by Vehicle/Driver with severity indicators
- Reusable `ExpiryBadge` component (green >30d, yellow 15-30d, orange 7-15d, red <7d/expired)
- Toast notifications (react-hot-toast) with navy/amber theme

---

## 🛠 Tech Stack

| Layer | Technology |
|---|---|
| **Runtime** | Node.js 18+ |
| **Frontend** | React 18, Vite 5, Tailwind CSS 3 |
| **Backend** | Express.js 4 |
| **Database** | MongoDB 8 (Mongoose ODM) |
| **State Management** | React Context + Zustand |
| **Data Fetching** | TanStack React Query 5 |
| **Forms** | React Hook Form 7 + Yup validation |
| **Charts** | Recharts 2 |
| **Icons** | Lucide React |
| **PDF** | PDFKit (server-side), dynamic import (client download) |
| **Excel Export** | XLSX (SheetJS) |
| **Auth** | JWT (jsonwebtoken), bcryptjs |
| **Email** | Nodemailer |
| **Security** | Helmet, CORS, express-rate-limit, express-mongo-sanitize, HPP |
| **Logging** | Morgan |
| **File Upload** | Multer |

---

## 📁 Project Structure

```
jb-roadlines-erp/
├── client/                          # React frontend (Vite)
│   ├── src/
│   │   ├── api/                     # Axios instance + API functions
│   │   ├── components/
│   │   │   ├── alerts/              # ExpiryAlertBanner, AlertsModal, ExpiryBadge
│   │   │   ├── layout/              # DashboardLayout (sidebar + mobile tabs)
│   │   │   └── shared/              # LoadingOverlay, ConfirmModal
│   │   ├── context/                 # AuthContext, ThemeContext
│   │   ├── hooks/                   # useAuth, useData, useTrips
│   │   ├── pages/
│   │   │   ├── Auth/                # Login, Forgot/Reset Password
│   │   │   ├── Billing/             # Invoices list, detail, create
│   │   │   ├── Customers/           # CRM list, detail, form modal
│   │   │   ├── Dashboard/           # Main dashboard
│   │   │   ├── Drivers/             # Driver list, detail, form modal
│   │   │   ├── Finance/             # Dashboard, Expenses, Ledger, P&L
│   │   │   ├── Fleet/               # Vehicles list, detail, add
│   │   │   ├── Settings/            # Profile, Users
│   │   │   └── Trips/               # Trip list, detail, add (4-step wizard)
│   │   ├── utils/                   # Formatting helpers (currency, date, GST)
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.development
│   ├── .env.production
│   └── vite.config.js
│
├── server/                          # Express backend
│   ├── config/                      # DB connection with retry logic
│   ├── controllers/                 # Route handlers (10 controllers)
│   ├── middleware/                  # Auth, error handler, upload
│   ├── models/                      # Mongoose models (8 models)
│   ├── routes/                      # Express routers (11 route files)
│   ├── scripts/                     # Database seeder
│   ├── utils/                       # GST calculator, helpers
│   ├── validators/                  # express-validator schemas
│   └── server.js                    # App entry point
│
├── .env.example                     # Environment template (safe to commit)
├── .gitignore                       # Comprehensive ignore rules
├── package.json                     # Root scripts (dev, build, seed)
└── README.md
```

---

## 📋 Prerequisites

- **Node.js** ≥ 18.0.0
- **npm** ≥ 9.0.0
- **MongoDB** — local instance or [MongoDB Atlas](https://www.mongodb.com/atlas) (free M0 cluster)

---

## 🚀 Local Development Setup

### 1. Clone & Install

```bash
git clone <your-repo-url>
cd jb-roadlines-erp
npm run install:all
```

### 2. Configure Environment

Copy the template and fill in your values:

```bash
cp .env.example server/.env
```

Then edit `server/.env` with your MongoDB URI and JWT secret:

```env
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/jb_roadlines_erp
JWT_SECRET=your_secure_random_string_here
CLIENT_URL=http://localhost:5173
```

The client `.env` files are pre-configured with defaults (`localhost:5000` for dev).

### 3. Seed the Database

```bash
npm run seed
```

This creates:
- 1 admin user (`admin@jbroadlines.com` / `Admin@123`)
- 5 sample vehicles
- 5 sample drivers
- 10 sample customers
- 20 sample trips across all statuses

To re-seed fresh data:

```bash
npm run seed -- --drop
```

### 4. Start Development

```bash
npm run dev
```

This starts both servers concurrently:
- **Backend** → `http://localhost:5000`
- **Frontend** → `http://localhost:5173`

Open `http://localhost:5173` and log in with the seeded admin credentials.

---

## 🔧 Environment Variables

### Server (`server/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | Environment (`development` / `production`) |
| `PORT` | No | `5000` | Server port |
| `MONGO_URI` | **Yes** | — | MongoDB connection string |
| `JWT_SECRET` | **Yes** | — | Secret key for JWT signing |
| `JWT_EXPIRE` | No | `7d` | JWT token expiry |
| `CLIENT_URL` | No | `http://localhost:5173` | CORS allowed origin |
| `SMTP_HOST` | No | — | Email server host (for password reset) |
| `SMTP_PORT` | No | `587` | Email server port |
| `SMTP_EMAIL` | No | — | Email sender address |
| `SMTP_PASSWORD` | No | — | Email sender app password |
| `DEFAULT_GST_RATE` | No | `18` | Default GST percentage |
| `COMPANY_GSTIN` | No | — | Company GST number (for invoices) |
| `UPLOAD_PATH` | No | `./uploads` | File upload directory |

### Client

| File | Variable | Description |
|---|---|---|
| `.env.development` | `VITE_API_URL` | API base URL in dev (`http://localhost:5000/api`) |
| `.env.production` | `VITE_API_URL` | API base URL in production |

---

## 📡 API Reference

Base URL: `http://localhost:5000/api/v1`

### Authentication

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/auth/register` | — | Register new user |
| `POST` | `/auth/login` | — | Login, returns JWT |
| `POST` | `/auth/logout` | Required | Logout, clear cookie |
| `GET` | `/auth/me` | Required | Get current user |
| `PUT` | `/auth/change-password` | Required | Update password |
| `POST` | `/auth/forgotpassword` | — | Send reset email |
| `PUT` | `/auth/resetpassword/:token` | — | Reset password |

### Users

| Method | Endpoint | Auth | Roles |
|---|---|---|---|
| `GET` | `/users` | Required | Admin, SuperAdmin |
| `GET` | `/users/:id` | Required | Admin, SuperAdmin |
| `PUT` | `/users/:id` | Required | Admin, SuperAdmin |
| `DELETE` | `/users/:id` | Required | Admin, SuperAdmin |

### Fleet (Vehicles)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/vehicles` | Required | List all vehicles (search, status, type filters) |
| `GET` | `/vehicles/alerts/expiring` | Required | Vehicles with expiring documents |
| `POST` | `/vehicles` | Required | Create vehicle (Admin, Manager) |
| `GET` | `/vehicles/:id` | Required | Get vehicle by ID |
| `PUT` | `/vehicles/:id` | Required | Update vehicle (Admin, Manager) |
| `DELETE` | `/vehicles/:id` | Required | Delete vehicle (Admin) |
| `GET` | `/vehicles/:id/trips` | Required | Vehicle trip history |
| `GET` | `/vehicles/:id/maintenance` | Required | Vehicle maintenance records |

### Drivers

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/drivers` | Required | List all drivers (search, status filters) |
| `GET` | `/drivers/alerts/expiring-licenses` | Required | Drivers with expiring licenses |
| `POST` | `/drivers` | Required | Create driver (Admin, Manager) |
| `GET` | `/drivers/:id` | Required | Get driver by ID |
| `PUT` | `/drivers/:id` | Required | Update driver (Admin, Manager) |
| `DELETE` | `/drivers/:id` | Required | Delete driver (Admin) |
| `GET` | `/drivers/:id/trips` | Required | Driver trip history |
| `GET` | `/drivers/:id/earnings` | Required | Driver earnings summary |

### Customers

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/customers` | Required | List all customers (search, category filters) |
| `POST` | `/customers` | Required | Create customer (Admin, Manager) |
| `GET` | `/customers/:id` | Required | Get customer by ID |
| `PUT` | `/customers/:id` | Required | Update customer (Admin, Manager) |
| `DELETE` | `/customers/:id` | Required | Deactivate customer (Admin) |
| `GET` | `/customers/:id/invoices` | Required | Customer invoices |
| `GET` | `/customers/:id/ledger` | Required | Customer ledger (date range) |
| `GET` | `/customers/:id/outstanding` | Required | Customer outstanding balance |

### Trips

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/trips` | Required | List all trips (status, date, search filters) |
| `POST` | `/trips` | Required | Create trip (Admin, Manager, Dispatcher) |
| `GET` | `/trips/:id` | Required | Get trip with populated relations |
| `PUT` | `/trips/:id` | Required | Update trip details |
| `DELETE` | `/trips/:id` | Required | Delete trip (Admin) |
| `PUT` | `/trips/:id/status` | Required | Update trip status (lifecycle flow) |
| `POST` | `/trips/:id/expenses` | Required | Add expense to trip |

### Invoices

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/invoices` | Required | List all invoices (status, date filters) |
| `GET` | `/invoices/outstanding` | Required | Outstanding invoices summary |
| `POST` | `/invoices` | Required | Create invoice (Admin, Accountant) |
| `POST` | `/invoices/generate/:tripId` | Required | Auto-generate invoice from trip |
| `GET` | `/invoices/:id` | Required | Get invoice detail |
| `GET` | `/invoices/:id/pdf` | Required | Download invoice as PDF |
| `PUT` | `/invoices/:id/status` | Required | Update status (sent/paid/overdue) |
| `POST` | `/invoices/:id/payment` | Required | Record payment |

### Finance

| Method | Endpoint | Auth | Roles |
|---|---|---|---|
| `GET` | `/finance/summary` | Required | Admin, Accountant, Manager |
| `GET` | `/finance/cashflow` | Required | Admin, Accountant, Manager |
| `GET` | `/finance/top-customers` | Required | Admin, Accountant, Manager |
| `GET` | `/finance/vehicle-performance` | Required | Admin, Accountant, Manager |
| `GET` | `/finance/profit-loss` | Required | Admin, Accountant, Manager |
| `GET` | `/finance/trial-balance` | Required | Admin, Accountant, Manager |
| `GET` | `/finance` | Required | Ledger entries (party, date range filters) |
| `POST` | `/finance` | Required | Create ledger/journal entry |
| `GET` | `/finance/:id` | Required | Get ledger entry by ID |

### Expenses

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/expenses` | Required | List expenses (category, date filters) |
| `GET` | `/expenses/summary` | Required | Expense category summary |
| `POST` | `/expenses` | Required | Create expense |
| `GET` | `/expenses/:id` | Required | Get expense by ID |
| `PUT` | `/expenses/:id` | Required | Update expense (Admin, Accountant) |
| `DELETE` | `/expenses/:id` | Required | Delete expense (Admin) |

### Dashboard

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/dashboard` | Required | Aggregated KPIs, charts data |

### Uploads

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/upload` | Required | Upload file (image, document) |
| `GET` | `/upload/:filename` | Required | Retrieve uploaded file |

---

## 📜 Available Scripts

### Root (`package.json`)

```bash
npm run dev          # Start both server + client concurrently
npm run server       # Start backend only (nodemon)
npm run client       # Start frontend only (Vite dev server)
npm run build        # Production build of React client
npm run seed         # Seed database with sample data
npm run install:all  # Install dependencies for all packages
```

### Server (`server/package.json`)

```bash
npm start            # Start production server
npm run dev          # Start dev server with nodemon
```

### Client (`client/package.json`)

```bash
npm run dev          # Vite dev server with HMR
npm run build        # Production build → client/dist/
npm run preview      # Preview production build locally
```

---

## 🌱 Database Seeding

```bash
# Seed with sample data (skips if data exists)
npm run seed

# Drop existing data and re-seed fresh
npm run seed -- --drop
```

Seeded data includes:
| Entity | Count | Details |
|---|---|---|
| Admin User | 1 | `admin@jbroadlines.com` / `Admin@123` |
| Vehicles | 5 | Truck, Trailer, Container, Tanker, Pickup |
| Drivers | 5 | Various license types and statuses |
| Customers | 10 | Mix of premium/regular/occasional |
| Trips | 20 | All statuses (scheduled → completed) |

---

## 🔒 Security

### What's Protected

- **All `.env*` files** are blocked in `.gitignore` (except `.env.example` which has template values only)
- **No hardcoded secrets** — all credentials come from environment variables
- **JWT tokens** with expiry, HTTP-only cookie support
- **Helmet.js** — 11 security headers
- **Rate limiting** — 100 requests per 15 minutes per IP
- **MongoDB injection protection** — express-mongo-sanitize
- **HTTP Parameter Pollution** protection — HPP
- **CORS** — whitelist origin enforcement
- **Input validation** — express-validator on all routes


---


**Built with ❤️ for the Indian logistics industry.**
