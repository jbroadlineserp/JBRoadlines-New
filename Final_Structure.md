# JB Roadlines ERP — Final Optimized Firestore Database Structure

> **Primary Goal:** Eliminate the **1.2 million reads / 3–4 hours** bottleneck by combining **document grouping**, **maps & arrays**, **date-wise / month-wise partitioning**, **400 KB sharding/chunking** (safe under Firestore's 1 MiB limit), **pre-aggregated summary documents**, **atomic counters**, and **denormalized display fields** — derived from a complete audit of `Old_db.docx`, `structure.docx`, `JBRoadLines_Firestore_Optimized_Structure.md`, and the entire `server/` + `client/` codebase.

---

## 1. Executive Summary & Collection Inventory

### 1.1 Architecture Totals

| Metric | Count | Details |
|---|---:|---|
| **Main (Top-Level) Collections** | **22** | 19 Domain Collections + 3 Optimization/Infra Collections (`systemSummaries`, `recordIndex`, `counters`) |
| **Subcollections** | **13** | `days` (1) + `chunks` (7 active monthly + 5 overflow-only if >400 KB) |
| **Embedded Subdocuments (Maps & Arrays)** | **30+ types** | Nested maps inside records (`capacity`, `documents.*`, `fuelStats`, `address`, `salary`, `bankDetails`, `origin`, `destination`, `cargo`, `freight`, `billerDetails`, `recipientDetails`, `stats`, `records`, `rates`, `summary`, etc.) + bounded arrays (`expenses[]`, `lineItems[]`, `payments[]`, `chunkList[]`) |
| **Firebase Storage Buckets** | **1** | `jb-roadlines.firebasestorage.app` (binary files only; URLs stored in Firestore) |

> **Important Note on `enquiries`:** In the codebase (`server/routes/enquiryRoutes.js` and `Old_db.docx`), `enquiries` is populated externally by the public website contact form. Therefore `enquiries/{enquiryId}` remains 1 document per enquiry (with paginated `.limit()` reads) so external form submissions never break. All internal ERP collections use grouped/sharded/monthly-chunked structures.

---

### 1.2 Why the Old Database Burned 1.2 Million Reads in 3–4 Hours

Auditing `server/models/firestoreHelper.js` and `server/controllers/*.js` revealed **6 exact root causes**:

| # | Root Cause in Codebase | Actual Code Evidence | Impact |
|---|---|---|---|
| 1 | **Hardcoded Full-Collection Scans (`isSmallCollection`)** | `firestoreHelper.js` ran `this._col().get()` on 12 collections every 15 seconds (TTL) or on every serverless cold start | Every query read **100% of every collection** |
| 2 | **`aggregate()` Without Initial Filter** | `dashboardController.js`, `driverLedgerController.js`, `expenseController.js`, `financeController.js` scanned entire collections in memory | 1 dashboard open triggered **14+ full-collection scans** |
| 3 | **Cross-Collection Full Scans on Single Views** | `getDriver` scanned ALL `trips` & ALL `driverLedgerEntries`; `getExpenses` scanned ALL `expenses` + ALL `ledgerEntries`; `getFleetAverageReport` scanned ALL `vehicles` + `mileageLogs` + `expenses` | Single-page views cost **thousands of reads** |
| 4 | **N+1 `.populate()` Reads** | `FirestoreQuery._exec()` called `doc.populate()` sequentially per row (`Trip` × 3 refs, `Expense` × 4 refs, `Invoice` × 2 refs) with no batching | 500 rows × 3 refs = **+1,500 reads per list call** |
| 5 | **`countDocuments()` on Every Write** | `Driver.js`, `Customer.js`, `Trip.js`, `Invoice.js`, `Expense.js`, `LedgerEntry.js`, `CCLedgerEntry.js` ran full scans in `beforeCreate` just to generate sequential IDs | Every single `POST` caused a **full-collection read** |
| 6 | **1-Doc-Per-Row High-Frequency Logs** | `driverAttendances` (30–100 drivers × 30 days = 900–3,000 docs/mo), `driverLedgerEntries`, `expenses`, `ledgerEntries`, `mileageLogs`, `freightAuditLogs` | Monthly reports read **thousands of tiny docs** |

---

### 1.3 Comparison of the 3 Reference Files vs Final Decision

| Aspect | `Old_db.docx` | `structure.docx` | `JBRoadLines_Firestore_Optimized_Structure.md` | **Final Structure (This Design)** |
|---|---|---|---|---|
| **Master Data (`vehicles`, `drivers`, `customers`, `plants`)** | 1 doc per record (high reads on list) | Sharded maps (`shard_000`) — good for bulk list reads | 1 doc per record (better for single lookup, worse for full fleet load) | **Sharded maps (`shard_000` + `metadata`)** — loads entire fleet/drivers/customers/plants in **1 read each** |
| **`plantDocuments` & `vehicleMaintenances`** | Flat 1-doc-per-record | **Flawed:** Grouped by `YYYY-MM` (breaks `?plantId=` & `?vehicleId=` & `nextDueDate` alerts) | Subcollections under `plants` / `vehicles` (1 read per child doc) | **Grouped by parent entity (`plantDocuments/{plantId}`, `vehicleMaintenances/{vehicleId}`)** — **1 read** for all docs of a plant/vehicle |
| **`driverAttendances`** | 1 doc per driver per day (1,500+ reads/mo) | `YYYY-MM/days/YYYY-MM-DD/chunks/chunk_000` (over-nested extra subcollection per day) | `YYYY-MM` (`summary` map) + `days/{YYYY-MM-DD}` (`records` map) | **`YYYY-MM` (pre-computed `summary` map) + `days/{YYYY-MM-DD}` (`records` map inline, overflow `chunks` only if >400 KB)** |
| **`trips` & `invoices`** | 1 doc per record | `YYYY-MM/chunks` only (breaks active-trips, unpaid-invoices & ERV duplicate checks) | 1 doc per record (no monthly batching; still costly for cashflow/reports) | **Monthly inline/chunked (`YYYY-MM`) + Hot Summary Docs (`systemSummaries/activeTrips`, `outstandingInvoices`) + `ervRegistry`** |
| **Lookup Indexes** | None (full scans) | None (admits full chunk scans needed) | **Bloated:** 6 separate 1-doc-per-record index collections (`expenseIndex`, etc.) | **Self-describing IDs (`exp_202604_xxxx`) + Sharded `recordIndex` (~8,000 IDs per 1 doc)** — **99% fewer index docs/writes** |
| **Dashboard & Alerts** | 14 parallel full-collection queries | Not addressed | Not addressed | **Pre-computed `systemSummaries/dashboard`, `alerts`, `activeTrips`, `outstandingInvoices`** — **1–2 reads total** |
| **`.populate()` Overhead** | N+1 doc reads | Not addressed | Not addressed | **Lightweight denormalized display fields** (`vehicleRegNo`, `driverName`, `customerName`) — **0 populate reads** |

---

## 2. Complete Firestore Hierarchy (Collections, Subcollections & Subdocuments)

```text
firestore/
│
├── 1.  users/                                [Individual Docs — Auth & Staff]
│       └── {userId}
│
├── 2.  vehicles/                             [Sharded Master Map — Fleet]
│       ├── metadata                          (counts, shard routing map: vehicleId -> shardId)
│       └── shard_{NNN}                       (records: map<vehicleId, VehicleRecord>, max 400 KB)
│           └── (subdocs inside each record: capacity, documents.{14 doc types}, fuelStats)
│
├── 3.  drivers/                              [Sharded Master Map — Drivers]
│       ├── metadata                          (counts, shard routing map: driverId -> shardId)
│       └── shard_{NNN}                       (records: map<driverId, DriverRecord>, max 400 KB)
│           └── (subdocs inside each record: address, salary, bankDetails, documents.{8 doc types})
│
├── 4.  customers/                            [Sharded Master Map — Customers]
│       ├── metadata                          (counts, shard routing map: customerId -> shardId)
│       └── shard_{NNN}                       (records: map<customerId, CustomerRecord>, max 400 KB)
│           └── (subdocs inside each record: billingAddress, shippingAddress)
│
├── 5.  plants/                               [Sharded Master Map — Plants]
│       ├── metadata                          (counts, shard routing map: plantId -> shardId)
│       └── shard_{NNN}                       (records: map<plantId, PlantRecord>, max 400 KB)
│
├── 6.  plantDocuments/                       [Grouped by Plant — Work Order PDFs]
│       └── {plantId}                         (inline documents: map<docId, PlantDocRecord>)
│           └── chunks/                       [Subcollection — overflow only if >400 KB]
│               └── chunk_{NNN}
│
├── 7.  vehicleMaintenances/                  [Grouped by Vehicle — Service History]
│       └── {vehicleId}                       (inline records: map<maintId, MaintenanceRecord>)
│           └── chunks/                       [Subcollection — overflow only if >400 KB]
│               └── chunk_{NNN}
│
├── 8.  freightMasters/                       [Grouped by Plant — Rate Cards]
│       └── {plantId}                         (inline rates: map<rateId, RateRecord>)
│           └── chunks/                       [Subcollection — overflow only if >400 KB]
│               └── chunk_{NNN}
│
├── 9.  freightAuditLogs/                     [Month-Wise + Chunked]
│       └── {YYYY-MM}                         (monthly header: totalCount, chunkList)
│           └── chunks/                       [Subcollection]
│               └── chunk_{NNN}               (records: map<logId, AuditLogRecord>)
│
├── 10. driverAttendances/                    [Month-Wise Summary + Date-Wise Days]
│       └── {YYYY-MM}                         (summary: map<driverId, MonthlyAttendanceSummary>)
│           └── days/                         [Subcollection]
│               └── {YYYY-MM-DD}              (records: map<driverId, AttendanceRecord>)
│
├── 11. driverSettlements/                    [Month-Wise Map]
│       └── {YYYY-MM}                         (inline records: map<driverId, SettlementRecord>)
│           └── chunks/                       [Subcollection — overflow only if >400 KB]
│               └── chunk_{NNN}
│
├── 12. driverLedgerEntries/                  [Month-Wise + Chunked + Driver Rollup]
│       └── {YYYY-MM}                         (driverTotals: map<driverId, MonthTotals>, chunkList)
│           └── chunks/                       [Subcollection]
│               └── chunk_{NNN}               (records: map<entryId, DriverLedgerRecord>)
│
├── 13. trips/                                [Month-Wise + Chunked + Monthly Rollup]
│       └── {YYYY-MM}                         (stats: byStatus, byPlant, byDriver, byCustomer, chunkList)
│           └── chunks/                       [Subcollection]
│               └── chunk_{NNN}               (records: map<tripId, TripRecord>)
│                   └── (subdocs inside each record: origin, destination, cargo, freight, expenses[])
│
├── 14. invoices/                             [Month-Wise Inline / Chunked]
│       └── {YYYY-MM}                         (inline records if <=400 KB + monthly stats)
│           └── chunks/                       [Subcollection — overflow only if >400 KB]
│               └── chunk_{NNN}               (records: map<invoiceId, InvoiceRecord>)
│                   └── (subdocs inside each record: billerDetails, recipientDetails, lineItems[], payments[])
│
├── 15. expenses/                             [Month-Wise + Chunked + Category Rollup]
│       └── {YYYY-MM}                         (totalAmount, categoryTotals, chunkList)
│           └── chunks/                       [Subcollection]
│               └── chunk_{NNN}               (records: map<expenseId, ExpenseRecord>)
│
├── 16. ledgerEntries/                        [Month-Wise + Chunked + FY Rollup]
│       └── {YYYY-MM}                         (totalDebit, totalCredit, byAccount, chunkList)
│           └── chunks/                       [Subcollection]
│               └── chunk_{NNN}               (records: map<entryId, LedgerEntryRecord>)
│
├── 17. ccLedgerEntries/                      [Month-Wise + Chunked]
│       └── {YYYY-MM}                         (totalDebit, totalCredit, chunkList)
│           └── chunks/                       [Subcollection]
│               └── chunk_{NNN}               (records: map<entryId, CCLedgerRecord>)
│
├── 18. mileageLogs/                          [Month-Wise + Chunked]
│       └── {YYYY-MM}                         (vehicleTotals, chunkList)
│           └── chunks/                       [Subcollection]
│               └── chunk_{NNN}               (records: map<logId, MileageLogRecord>)
│
├── 19. enquiries/                            [Individual Docs — External Website Form]
│       └── {enquiryId}
│
├── 20. systemSummaries/                      [Pre-Computed Hot Cache Docs — 1-Read Dashboards]
│       ├── dashboard                         (fleet counts, monthly revenue/expense trend, top customers)
│       ├── activeTrips                       (map<tripId, ActiveTripSummary> for live/in-transit trips)
│       ├── outstandingInvoices               (map<invoiceId, UnpaidInvoiceSummary> for unpaid/overdue)
│       └── alerts                            (expiring vehicle docs, driver licenses, maintenance due)
│
├── 21. recordIndex/                          [Compact Sharded Lookup & Uniqueness Maps]
│       ├── erv_shard_{NNN}                   (map<ervNumber, "YYYY-MM|chunk_000|tripId">)
│       ├── invoiceNo_shard_{NNN}             (map<invoiceNumber, "YYYY-MM|chunk_000|invoiceId">)
│       ├── freightRates                      (map<rateId, "plantId|chunkId">)
│       └── legacy_{collection}_{NNN}         (map<legacyUuid, "YYYY-MM|chunk_NNN"> — legacy ID fallback only)
│
└── 22. counters/                             [Atomic Sequence Counters — Replaces countDocuments()]
        ├── drivers                           (seq)
        ├── customers                         (seq)
        ├── trips                             (byMonth: map<YYYYMM, number>)
        ├── invoices                          (byFy: map<FY, number>, byIoclCustomer: map<customerId, number>)
        ├── expenses                          (seq)
        ├── ledgerEntries                     (seq)
        └── ccLedgerEntries                   (seq)

firebase-storage/ (jb-roadlines.firebasestorage.app)
├── attachments/{filename}
├── vehicles/{docType}/{uuid}.{ext}
├── drivers/{docType}/{uuid}.{ext}
├── maintenance/{uuid}.{ext}
└── plants/{uuid}.{ext}
```

> **Wait — count check:** `users` (1) through `enquiries` (19) = **19 domain collections**, plus `systemSummaries` (20), `recordIndex` (21), and `counters` (22) = **22 top-level collections** total. *(Note: `plantDocuments` and `vehicleMaintenances` are top-level entity-keyed containers rather than subcollections under `sharded` `plants`/`vehicles` because `plants` and `vehicles` use `shard_000` documents, not `{plantId}`/`{vehicleId}` documents — Firestore subcollections can only attach to actual document paths.)*

---

## 3. Subdocuments (Embedded Maps & Arrays) vs Subcollections — Design Rule

| Pattern | When Used in This Schema | Examples |
|---|---|---|
| **Embedded Map (Subdocument inside a Document)** | Fixed-cardinality 1:1 or small bounded nested objects belonging strictly to one record | `vehicle.capacity`, `vehicle.documents.*`, `vehicle.fuelStats`, `driver.address`, `driver.salary`, `driver.bankDetails`, `driver.documents.*`, `customer.billingAddress`, `customer.shippingAddress`, `trip.origin`, `trip.destination`, `trip.cargo`, `trip.freight`, `invoice.billerDetails`, `invoice.recipientDetails` |
| **Embedded Array (inside a Document)** | Small, bounded ordered lists (<50 items) read & displayed together with the parent | `trip.expenses[]`, `invoice.lineItems[]`, `invoice.payments[]`, `chunkList[]` |
| **Entity-Grouped Inline Map + Overflow Subcollection** | Children queried exclusively by 1 parent ID (`plantId`, `vehicleId`, `monthKey`) that fit in <400 KB | `plantDocuments/{plantId}`, `vehicleMaintenances/{vehicleId}`, `freightMasters/{plantId}`, `driverSettlements/{YYYY-MM}`, `invoices/{YYYY-MM}` |
| **Month-Wise Parent + `chunks/` Subcollection** | Unbounded high-volume operational logs (`trips`, `expenses`, `ledgerEntries`, `ccLedgerEntries`, `driverLedgerEntries`, `mileageLogs`, `freightAuditLogs`) | `{collection}/{YYYY-MM}/chunks/chunk_{NNN}` |
| **Date-Wise `days/` Subcollection** | Daily snapshots queried both by exact date and monthly summary | `driverAttendances/{YYYY-MM}/days/{YYYY-MM-DD}` |

---

## 4. Detailed Schema for Every Collection, Subcollection & Subdocument

### 4.1 `users` (Individual Documents)
- **Path:** `users/{userId}`
- **Subcollections:** None | **Subdocuments:** None
- **Why Individual:** Small collection (staff accounts), queried by `email` on login (`where('email', '==', email).limit(1)`) and cached in memory on `protect` middleware.
- **Fields:**
  - `id`: `string`
  - `name`: `string` (max 60)
  - `email`: `string` (lowercase, unique login identifier)
  - `password`: `string` (bcrypt hash — *omit if migrating auth to Firebase Auth*)
  - `role`: `string` (`superadmin` | `admin` | `manager` | `accountant` | `dispatcher` | `driver` | `viewer`)
  - `phone`: `string`
  - `avatar`: `string | null`
  - `isActive`: `boolean`
  - `lastLogin`: `Timestamp | number | null`
  - `resetPasswordToken`: `string | null` (SHA-256 hash)
  - `resetPasswordExpire`: `number | null` (epoch ms)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 4.2 `vehicles` (Sharded Master Collection)
- **Path:** `vehicles/metadata` and `vehicles/shard_{NNN}`
- **Subcollections:** None (maintenance lives in `vehicleMaintenances/{vehicleId}`)
- **Why Sharded:** Fleet size (20–150 trucks × ~2 KB = 40–300 KB) fits in **1 shard document (`shard_000`)**. Reading the entire fleet for Fleet Page, Trip Wizard, Mileage Report, or Vehicle P&L takes **1 read** instead of 100+ reads.
- **`vehicles/metadata` Fields:**
  - `totalRecords`: `number`
  - `activeCount`: `number`
  - `shardCount`: `number`
  - `activeShardId`: `string` (`shard_000`)
  - `shardBytes`: `map<shardId, number>` *(updated only on create/delete/shard-rotation, not on every status update)*
  - `index`: `map<vehicleId, shardId>` (O(1) lookup for which shard holds `vehicleId`)
  - `updatedAt`: `Timestamp`
- **`vehicles/shard_{NNN}` Fields:**
  - `shardId`: `string`
  - `recordCount`: `number`
  - `estimatedBytes`: `number`
  - `isFull`: `boolean`
  - `updatedAt`: `Timestamp`
  - `records`: `map<vehicleId, VehicleRecord>`
    - `id`: `string`
    - `registrationNumber`: `string` (e.g. `GJ-04-AW-7335`)
    - `vehicleType`: `string` (`truck` | `trailer` | `tanker` | `mini-truck` | `container` | `pickup` | `lcv` | `other`)
    - `make`: `string`
    - `model`: `string`
    - `year`: `number`
    - **`capacity`** *(subdocument)*: `{ value: number, unit: string }`
    - `fuelType`: `string` (`diesel` | `petrol` | `cng` | `electric` | `hybrid`)
    - `status`: `string` (`active` | `in_transit` | `maintenance` | `idle` | `retired` | `available` | `on-trip` | `inactive`)
    - `isActive`: `boolean`
    - `odometerReading`: `number`
    - `latestOdometer`: `number | null` *(synced on fuel/mileage log — eliminates `MileageLog.find().sort()` lookup!)*
    - `currentDriver`: `string | null` (ref → `drivers`)
    - `currentDriverName`: `string | null` *(denormalized — avoids `.populate()`)*
    - `assignedPlant`: `string | null` (ref → `plants`)
    - `currentLocation`: `string` (resolved plant name)
    - `emiAmount`: `number`
    - `emiEndDate`: `Timestamp | string | null`
    - `loanClosingDate`: `Timestamp | string | null`
    - `lastServiceDate`: `Timestamp | string | null`
    - `nextServiceDue`: `Timestamp | string | null`
    - `notes`: `string`
    - **`fuelStats`** *(subdocument, pre-aggregated)*: `{ totalKm: number, totalFuelLitres: number, avgMileage: number, lastLogDate: string | null }`
    - **`documents`** *(subdocument of 14 doc maps)*:
      - `rc`: `{ number, expiryDate, fileUrl }`
      - `insurance`: `{ policyNumber, provider, expiryDate, fileUrl }`
      - `fitness`: `{ certificateNumber, expiryDate, fileUrl }`
      - `pollution`: `{ certificateNumber, expiryDate, fileUrl }`
      - `permit`: `{ number, expiryDate, fileUrl }`
      - `nationalPermit`: `{ number, expiryDate, fileUrl }`
      - `statePermit`: `{ number, expiryDate, fileUrl }`
      - `roadTax`: `{ number, expiryDate, fileUrl }`
      - `lifetimeTax`: `{ number, expiryDate, fileUrl }`
      - `cll`: `{ number, expiryDate, fileUrl }`
      - `loanClosing`: `{ number, amount, expiryDate, fileUrl }`
      - `cylinderInsurance`: `{ policyNumber, provider, expiryDate, fileUrl }`
      - `speedGovernor`: `{ number, fileUrl }`
      - `absCertificate`: `{ number, fileUrl }`
    - `createdBy`: `string` (ref → `users`)
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`
- **Excluded Virtuals (computed in API/UI):** `insuranceDaysLeft`, `cylinderInsuranceDaysLeft`, `registrationExpiry`, `insuranceExpiry`, `fitnessExpiry`, `permitExpiry`, `cylinderInsuranceExpiry`.
- **Canonical Cleanup:** Unify `assignedDriver` → `currentDriver`, `plant` → `currentLocation` + `assignedPlant`, and `url` → `fileUrl` (removing duplicate legacy aliases).

---

### 4.3 `drivers` (Sharded Master Collection)
- **Path:** `drivers/metadata` and `drivers/shard_{NNN}`
- **Subcollections:** None
- **Why Sharded:** 20–150 drivers × ~1.5 KB = 30–225 KB → **1 read** for `GET /drivers`, `getTodayAttendanceStatus`, `getMonthlySummary`, and `getDriverDashboardSummary`.
- **`drivers/metadata` Fields:** `totalRecords`, `activeCount`, `shardCount`, `activeShardId`, `shardBytes`, `index: map<driverId, shardId>`, `updatedAt`
- **`drivers/shard_{NNN}` Fields:** `shardId`, `recordCount`, `estimatedBytes`, `isFull`, `updatedAt`, `records: map<driverId, DriverRecord>`
  - `id`: `string`
  - `employeeId`: `string` (`JBR-DRV-XXXX`, from `counters/drivers`)
  - `name`: `string`
  - `phone`: `string`
  - `alternatePhone`: `string | null`
  - `email`: `string | null`
  - `dateOfBirth`: `Timestamp | string | null`
  - `assignedPlant`: `string | null`
  - `licenseNumber`: `string`
  - `licenseType`: `string` (`LMV` | `HMV` | `HPMV` | `HGMV` | `Transport`)
  - `licenseExpiryDate`: `Timestamp | string`
  - `licenseFileUrl`: `string | null`
  - `photo`: `string | null` (Firebase Storage URL)
  - `employmentType`: `string` (`permanent` | `contractual` | `temporary`)
  - `joiningDate`: `Timestamp | string | null`
  - `status`: `string` (`available` | `on_trip` | `on-trip` | `on_leave` | `inactive` | `active`)
  - `isActive`: `boolean`
  - `currentVehicle`: `string | null` (ref → `vehicles`)
  - `currentVehicleRegNo`: `string | null` *(denormalized)*
  - `monthlyAdvance`: `number`
  - `outstandingBalance`: `number` *(updated incrementally on ledger/settlement writes — eliminates `DriverLedgerEntry.find({})` scan in `getDriver`!)*
  - `totalTrips`: `number` *(incremented on trip create/cancel)*
  - `totalKms`: `number` *(incremented on trip complete/update)*
  - `activeLedgerMonths`: `array<string>` *(e.g. `["2026-03", "2026-04"]` — so `getDriverLedger` reads ONLY months where this driver has entries!)*
  - `activeTripMonths`: `array<string>` *(e.g. `["2026-03", "2026-04"]`)*
  - `rating`: `number`
  - `notes`: `string`
  - **`address`** *(subdocument)*: `{ street, city, state, pincode }`
  - **`salary`** *(subdocument)*: `{ base, dailyAllowance, perDay, perKm, perTrip }`
  - **`bankDetails`** *(subdocument)*: `{ accountNumber, ifscCode, bankName, accountHolderName }`
  - **`documents`** *(subdocument of 8 doc maps)*:
    - `aadhar`: `{ number, fileUrl }`
    - `pan`: `{ number, fileUrl }`
    - `drivingLicense`: `{ number, fileUrl }`
    - `driverPhoto`: `{ fileUrl }`
    - `gForm`: `{ number, issueDate, expiryDate, fileUrl }`
    - `hzghForm`: `{ number, issueDate, expiryDate, fileUrl }`
    - `policeVerification`: `{ number, issueDate, expiryDate, fileUrl }`
    - `trainingCard`: `{ number, issueDate, expiryDate, fileUrl }`
  - `createdBy`: `string` (ref → `users`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
- **Excluded Virtuals:** `licenseDaysLeft`, `aadhaarNumber`.

---

### 4.4 `customers` (Sharded Master Collection)
- **Path:** `customers/metadata` and `customers/shard_{NNN}`
- **Subcollections:** None
- **Why Sharded:** 10–100 customers × ~1 KB = 10–100 KB → **1 read** for entire customer directory.
- **`customers/metadata` Fields:** `totalRecords`, `activeCount`, `shardCount`, `activeShardId`, `shardBytes`, `index: map<customerId, shardId>`, `updatedAt`
- **`customers/shard_{NNN}` Fields:** `shardId`, `recordCount`, `estimatedBytes`, `isFull`, `updatedAt`, `records: map<customerId, CustomerRecord>`
  - `id`: `string`
  - `customerId`: `string` (`JBR-CUST-XXXX`, from `counters/customers`)
  - `companyName`: `string`
  - `contactPerson`: `string`
  - `phone`: `string`
  - `alternatePhone`: `string | null`
  - `email`: `string | null`
  - `gstin`: `string | null`
  - `pan`: `string | null`
  - **`billingAddress`** *(subdocument)*: `{ street, city, state, pincode, country }`
  - **`shippingAddress`** *(subdocument)*: `{ street, city, state, pincode, country }`
  - `category`: `string` (`regular` | `premium` | `occasional` | `new` | `blacklisted`)
  - `creditLimit`: `number`
  - `paymentTerms`: `number`
  - `leadSource`: `string`
  - `outstandingBalance`: `number`
  - `totalBusiness`: `number`
  - `activeInvoiceMonths`: `array<string>` *(for O(months) `getCustomerInvoices`)*
  - `activeLedgerMonths`: `array<string>` *(for O(months) `getCustomerLedger`)*
  - `notes`: `string`
  - `isActive`: `boolean`
  - `createdBy`: `string` (ref → `users`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 4.5 `plants` (Sharded Master Collection)
- **Path:** `plants/metadata` and `plants/shard_{NNN}`
- **Subcollections:** None (work-order documents live in `plantDocuments/{plantId}` and rate cards live in `freightMasters/{plantId}`)
- **Why Sharded:** 5–20 plants × ~0.6 KB = ~10 KB → **1 read** for all plants.
- **`plants/metadata` Fields:** `totalRecords`, `activeCount`, `shardCount`, `activeShardId`, `shardBytes`, `index: map<plantId, shardId>`, `updatedAt`
- **`plants/shard_{NNN}` Fields:** `shardId`, `recordCount`, `estimatedBytes`, `isFull`, `updatedAt`, `records: map<plantId, PlantRecord>`
  - `id`: `string`
  - `name`: `string`
  - `customerName`: `string | null`
  - `plantCode`: `string`
  - `address`: `string`
  - `state`: `string`
  - `stateCode`: `string`
  - `gstNumber`: `string`
  - `workOrderNumber`: `string`
  - `workOrderDate`: `string`
  - `loadingPrice`: `number`
  - `loadingPrice342`: `number`
  - `loadingPrice525`: `number`
  - `driverLoadingPrice342`: `number`
  - `driverLoadingPrice525`: `number`
  - `isActive`: `boolean`
  - `createdBy`: `string` (ref → `users`)
  - `updatedBy`: `string` (ref → `users`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
- **Excluded Virtual:** `companyName` (`doc.name`).

---

### 4.6 `plantDocuments` (Grouped by Plant + Overflow Chunks)
- **Path:** `plantDocuments/{plantId}` (and `plantDocuments/{plantId}/chunks/chunk_{NNN}` only if `estimatedBytes > 409600`)
- **Subcollections:** `chunks` (1 — created only on overflow)
- **Why Grouped by `plantId`:** `GET /api/v1/plant-documents?plantId=xxx` always fetches all documents for one plant → **1 read** (instead of `structure.docx`'s broken `YYYY-MM` grouping or 1-doc-per-file reads).
- **Parent Document Fields (`plantDocuments/{plantId}`):**
  - `plantId`: `string`
  - `plantName`: `string`
  - `docCount`: `number`
  - `estimatedBytes`: `number`
  - `chunked`: `boolean`
  - `activeChunkId`: `string | null`
  - `chunkList`: `array<string>`
  - `updatedAt`: `Timestamp`
  - `documents`: `map<docId, PlantDocRecord>` *(used inline while `chunked == false`)*
    - `id`: `string`
    - `plantId`: `string`
    - `plantName`: `string`
    - `startDate`: `string | Timestamp`
    - `endDate`: `string | Timestamp`
    - `fileUrl`: `string` (Firebase Storage URL)
    - `originalName`: `string`
    - `fileSize`: `number`
    - `uploadedBy`: `string` (ref → `users`)
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

---

### 4.7 `vehicleMaintenances` (Grouped by Vehicle + Overflow Chunks)
- **Path:** `vehicleMaintenances/{vehicleId}` (and `vehicleMaintenances/{vehicleId}/chunks/chunk_{NNN}` only if `estimatedBytes > 409600`)
- **Subcollections:** `chunks` (1 — created only on overflow)
- **Why Grouped by `vehicleId`:** `GET /vehicle-maintenance?vehicleId=xxx` fetches 1 vehicle's service history in **1 read**; upcoming due alerts are read in **1 read** from `systemSummaries/alerts`.
- **Parent Document Fields (`vehicleMaintenances/{vehicleId}`):**
  - `vehicleId`: `string`
  - `vehicleNumber`: `string` *(denormalized)*
  - `recordCount`: `number`
  - `estimatedBytes`: `number`
  - `chunked`: `boolean`
  - `activeChunkId`: `string | null`
  - `chunkList`: `array<string>`
  - `updatedAt`: `Timestamp`
  - `records`: `map<maintenanceId, MaintenanceRecord>` *(inline while `chunked == false`)*
    - `id`: `string`
    - `vehicle`: `string` (ref → `vehicles`)
    - `vehicleRegNo`: `string` *(denormalized)*
    - `maintenanceType`: `string`
    - `serviceDate`: `Timestamp | string`
    - `nextDueDate`: `Timestamp | string | null`
    - `remarks`: `string`
    - `attachment`: `string | null` (Firebase Storage URL)
    - `createdBy`: `string` (ref → `users`)
    - `createdByName`: `string` *(denormalized)*
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

---

### 4.8 `freightMasters` (Grouped by Plant + Overflow Chunks)
- **Path:** `freightMasters/{plantId}` (and `freightMasters/{plantId}/chunks/chunk_{NNN}` only if `estimatedBytes > 409600`)
- **Subcollections:** `chunks` (1 — created only on overflow)
- **Why Grouped by `plantId`:** Rate lookups filter by `pickupPlant`, and `getRates()` returns all rates per plant → **1 read per plant** (~5–10 reads for entire network, cached 5 min in memory).
- **Parent Document Fields (`freightMasters/{plantId}`):**
  - `plantId`: `string`
  - `plantName`: `string`
  - `rateCount`: `number`
  - `estimatedBytes`: `number`
  - `chunked`: `boolean`
  - `activeChunkId`: `string | null`
  - `chunkList`: `array<string>`
  - `updatedAt`: `Timestamp`
  - `rates`: `map<rateId, RateRecord>` *(inline while `chunked == false`)*
    - `id`: `string`
    - `destinationName`: `string`
    - `pickupPlant`: `string` (ref → `plants`)
    - `pickupPlantName`: `string` *(denormalized)*
    - `km`: `number`
    - `freight342`: `number`
    - `freight525`: `number`
    - `customFreight525`: `number`
    - `loadingAmount`: `number`
    - `unloadingAmount`: `number`
    - `unloadingAmount342`: `number`
    - `unloadingAmount525`: `number`
    - `rate14_2kg`: `number`
    - `rate5kg`: `number`
    - `rate10kg`: `number`
    - `rate19kg`: `number`
    - `isActive`: `boolean`
    - `createdBy`: `string`
    - `updatedBy`: `string`
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

---

### 4.9 `freightAuditLogs` (Month-Wise + Chunked)
- **Path:** `freightAuditLogs/{YYYY-MM}` and `freightAuditLogs/{YYYY-MM}/chunks/chunk_{NNN}`
- **Subcollections:** `chunks` (1)
- **Monthly Parent Fields (`freightAuditLogs/{YYYY-MM}`):** `month`, `year`, `activeChunkId`, `totalCount`, `chunkList`, `updatedAt`
- **Chunk Fields (`chunks/chunk_{NNN}`):** `chunkId`, `monthKey`, `recordCount`, `estimatedBytes`, `isFull`, `createdAt`, `updatedAt`, `records: map<logId, AuditLogRecord>`
  - `id`: `string` (`fal_{YYYYMM}_{shortId}`)
  - `freightMaster`: `string` (rateId)
  - `plantId`: `string` (ref → `plants`)
  - `destinationName`: `string` *(denormalized)*
  - `plantName`: `string` *(denormalized)*
  - `changedField`: `string`
  - `previousValue`: `any`
  - `newValue`: `any`
  - `userName`: `string`
  - `updatedBy`: `string` (ref → `users`)
  - `timestamp`: `Timestamp`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 4.10 `driverAttendances` (Month-Wise Summary + Date-Wise Days)
- **Path:** `driverAttendances/{YYYY-MM}` and `driverAttendances/{YYYY-MM}/days/{YYYY-MM-DD}`
- **Subcollections:** `days` (1)
- **Why This Design:**
  - `GET /driver-attendance/summary?month=4&year=2026` and `calculateMonthlySettlement` read **ONLY the 1 monthly parent doc (`driverAttendances/{YYYY-MM}`)** instead of 30 day docs or 1,500 individual docs!
  - `GET /driver-attendance/today-status` and `markDailyAttendance` read/update **ONLY 1 day doc (`days/{YYYY-MM-DD}`)** (each day is ~5–30 KB for 50–200 drivers — no nested `chunks` subcollection needed).
- **Monthly Parent Fields (`driverAttendances/{YYYY-MM}`):**
  - `month`: `number`
  - `year`: `number`
  - `totalDriversMarked`: `number`
  - `updatedAt`: `Timestamp`
  - `summary`: `map<driverId, MonthlyDriverAttendanceSummary>`
    - `present`: `number`
    - `absent`: `number`
    - `half_day`: `number`
    - `paid_leave`: `number`
    - `totalWorkingDays`: `number`
- **Day Document Fields (`driverAttendances/{YYYY-MM}/days/{YYYY-MM-DD}`):**
  - `date`: `Timestamp` (UTC midnight)
  - `dateStr`: `string` (`YYYY-MM-DD`)
  - `markedCount`: `number`
  - `updatedAt`: `Timestamp`
  - `records`: `map<driverId, AttendanceRecord>`
    - `id`: `string` (`att_{YYYYMMDD}_{driverId}`)
    - `driver`: `string` (ref → `drivers`)
    - `driverName`: `string` *(denormalized)*
    - `date`: `Timestamp`
    - `status`: `string` (`present` | `absent` | `half_day` | `paid_leave`)
    - `markedBy`: `string` (ref → `users`)
    - `markedByName`: `string` *(denormalized)*
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

---

### 4.11 `driverSettlements` (Month-Wise Map + Overflow Chunks)
- **Path:** `driverSettlements/{YYYY-MM}` (and `chunks/chunk_{NNN}` only if `estimatedBytes > 409600`)
- **Subcollections:** `chunks` (1 — created only on overflow)
- **Rule:** One settlement per driver per month; keyed by `driverId` inside `records`.
- **Parent Fields (`driverSettlements/{YYYY-MM}`):** `month`, `year`, `settledCount`, `estimatedBytes`, `chunked`, `activeChunkId`, `chunkList`, `updatedAt`, `records: map<driverId, SettlementRecord>`
  - `id`: `string` (`settle_{YYYYMM}_{driverId}`)
  - `driver`: `string` (ref → `drivers`)
  - `month`: `number` (1–12)
  - `year`: `number`
  - `baseSalary`: `number`
  - `dailyAllowanceAmount`: `number`
  - `monthlyAdvance`: `number`
  - `incentive`: `number`
  - `loadingCharges`: `number`
  - `unloadingCharges`: `number`
  - `kharchi`: `number`
  - `advances`: `number`
  - `otherExpenses`: `number`
  - `totalEarnings`: `number`
  - `totalDeductions`: `number`
  - `finalSalaryPayable`: `number`
  - `presentDays`: `number | null`
  - `absentDays`: `number | null`
  - `totalMonthDays`: `number | null`
  - `status`: `string` (`saved`)
  - `remarks`: `string`
  - `createdBy`: `string` (ref → `users`)
  - `createdByName`: `string` *(denormalized)*
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 4.12 `driverLedgerEntries` (Month-Wise + Chunked + Per-Driver Rollup)
- **Path:** `driverLedgerEntries/{YYYY-MM}` and `driverLedgerEntries/{YYYY-MM}/chunks/chunk_{NNN}`
- **Subcollections:** `chunks` (1)
- **Monthly Parent Fields (`driverLedgerEntries/{YYYY-MM}`):**
  - `month`: `number`, `year`: `number`, `activeChunkId`: `string`, `totalCount`: `number`, `chunkList`: `array<string>`, `updatedAt`: `Timestamp`
  - `driverTotals`: `map<driverId, { totalCredits, totalDebits, byEntryType: map<string, number> }>` *(answers `getDriverDashboardSummary` & `calculateMonthlySettlement` in **1 read** without loading chunks!)*
- **Chunk Fields (`chunks/chunk_{NNN}`):** `chunkId`, `monthKey`, `recordCount`, `estimatedBytes`, `isFull`, `createdAt`, `updatedAt`, `records: map<entryId, DriverLedgerRecord>`
  - `id`: `string` (`dle_{YYYYMM}_{shortId}`)
  - `driver`: `string` (ref → `drivers`)
  - `driverName`: `string` *(denormalized)*
  - `entryType`: `string` (`salary` | `daily_allowance` | `incentive` | `advance` | `kharchi` | `loading_charges` | `unloading_charges` | `payout` | `other_expense`)
  - `type`: `string` (`credit` | `debit`)
  - `amount`: `number`
  - `description`: `string`
  - `transactionDate`: `Timestamp`
  - `referenceType`: `string | null` (`DriverSettlement` | `Expense` | `Trip`)
  - `referenceId`: `string | null`
  - `referenceNumber`: `string | null`
  - `createdBy`: `string` (ref → `users`)
  - `createdByName`: `string` *(denormalized)*
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 4.13 `trips` (Month-Wise + Chunked + Monthly Summary)
- **Path:** `trips/{YYYY-MM}` (grouped by `scheduledDeparture` month, fallback `createdAt`) and `trips/{YYYY-MM}/chunks/chunk_{NNN}`
- **Subcollections:** `chunks` (1)
- **Why Monthly-Chunked + `systemSummaries/activeTrips`:**
  - Reading a month's trips (e.g., 200–300 trips) drops from **300 reads (+900 `.populate()` reads)** to **1–2 reads**!
  - Live active trips (`scheduled`, `loading`, `in_transit`, `unloading`) are mirrored in `systemSummaries/activeTrips` (**1 read**).
  - Duplicate ERV check reads `recordIndex/erv_shard_{NNN}` (**1 read**).
- **Monthly Parent Fields (`trips/{YYYY-MM}`):**
  - `month`: `number`, `year`: `number`, `activeChunkId`: `string`, `totalCount`: `number`, `chunkList`: `array<string>`, `updatedAt`: `Timestamp`
  - `stats`: *(subdocument — pre-aggregated monthly KPIs)*
    - `totalFreight`: `number`
    - `totalExpenses`: `number`
    - `byStatus`: `map<status, number>`
    - `byPlant`: `map<plantName, { plantId, tripCount, freightAmount }>`
    - `byCustomer`: `map<customerId, { companyName, tripCount, freightAmount }>`
    - `byDriver`: `map<driverId, { tripCount, totalKm }>`
    - `byVehicle`: `map<vehicleId, { tripCount, freightAmount, loadingAmount, unloadingAmount }>`
- **Chunk Fields (`chunks/chunk_{NNN}`):** `chunkId`, `monthKey`, `recordCount`, `estimatedBytes`, `isFull`, `createdAt`, `updatedAt`, `records: map<tripId, TripRecord>`
  - `id`: `string` (`trip_{YYYYMM}_{shortId}`)
  - `tripNumber`: `string` (`JBR-TRIP-YYYYMM-XXXX`, from `counters/trips`)
  - `ervNumber`: `string` (unique)
  - `vehicle`: `string | null` (ref → `vehicles`)
  - `vehicleRegNo`: `string | null` *(denormalized)*
  - `driver`: `string | null` (ref → `drivers`)
  - `driverName`: `string | null` *(denormalized)*
  - `customer`: `string | null` (ref → `customers`)
  - `customerName`: `string | null` *(denormalized)*
  - `invoice`: `string | null` (ref → `invoices`)
  - `pickupPlant`: `string`
  - `pickupPlantId`: `string | null` (ref → `plants`)
  - `destinationAgency`: `string`
  - `destinationAgencyId`: `string | null` (rateId in `freightMasters`)
  - **`origin`** *(subdocument)*: `{ city, state, address }`
  - **`destination`** *(subdocument)*: `{ city, state, address }`
  - `tripType`: `string` (`FTL`)
  - `scheduledDeparture`: `Timestamp | string | null`
  - `scheduledArrival`: `Timestamp | string | null`
  - `actualDeparture`: `Timestamp | string | null`
  - `actualArrival`: `Timestamp | string | null`
  - `distanceKm`: `number`
  - `actualKm`: `number | null`
  - `status`: `string` (`scheduled` | `loading` | `in_transit` | `unloading` | `completed` | `cancelled` | `delayed`)
  - `cancellationReason`: `string | null`
  - `loadingAmount`: `number`
  - `unloadingAmount`: `number`
  - `loadingPriceType`: `string` (`342` | `525` | `custom`)
  - `customLoadingPrice`: `number`
  - **`cargo`** *(subdocument)*: `{ description, quantity, quantityUnit, weight, weightUnit, value, cylinder5kg, cylinder10kg, cylinder14_2kg, cylinder19kg }`
  - **`freight`** *(subdocument)*: `{ amount, advancePaid, balanceDue, paymentMode, isCustomFreight525, masterFreight525, customFreight525Amount }`
  - **`expenses`** *(array of subdocuments)*: `[{ _id, type, category, amount, description, paidAt, date }]`
  - `remarks`: `string`
  - `notes`: `string`
  - `createdBy`: `string` (ref → `users`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
- **Excluded Virtuals:** `totalExpenses`, `netProfit`.

---

### 4.14 `invoices` (Month-Wise Inline + Overflow Chunks)
- **Path:** `invoices/{YYYY-MM}` (grouped by `invoiceDate` month; `chunks/chunk_{NNN}` created only if `estimatedBytes > 409600`)
- **Subcollections:** `chunks` (1 — overflow only)
- **Why Inline-First Monthly:** Typically 10–100 invoices/month × ~1.5 KB = 15–150 KB → **1 read** for the whole month! Unpaid invoices across all months are tracked in `systemSummaries/outstandingInvoices` (**1 read**).
- **Monthly Parent Fields (`invoices/{YYYY-MM}`):**
  - `month`: `number`, `year`: `number`, `totalCount`: `number`, `totalBilled`: `number`, `totalCollected`: `number`, `byStatus`: `map<status, { count, total }>`, `estimatedBytes`: `number`, `chunked`: `boolean`, `activeChunkId`: `string | null`, `chunkList`: `array<string>`, `updatedAt`: `Timestamp`
  - `records`: `map<invoiceId, InvoiceRecord>` *(inline while `chunked == false`)*
    - `id`: `string` (`inv_{YYYYMM}_{shortId}`)
    - `invoiceNumber`: `string` (`IOCL/{vendorCode}{MM}{YY}{seq}` or `JBR/INV/{FY}/{seq}`, from `counters/invoices`)
    - `customer`: `string | null` (ref → `customers`)
    - `customerName`: `string | null` *(denormalized)*
    - `trip`: `string | null` (ref → `trips`)
    - `trips`: `array<string>` (refs → `trips`)
    - `pickupPlant`: `string`
    - `pickupPlantId`: `string | null` (ref → `plants`)
    - `plantCode`: `string`
    - `workOrderNumber`: `string`
    - `workOrderDate`: `string`
    - `invoiceType`: `string` (`tax_invoice` | `proforma` | `credit_note` | `debit_note`)
    - `supplyType`: `string` (`intrastate` | `interstate`)
    - `placeOfSupply`: `string`
    - `reverseCharge`: `boolean`
    - `description`: `string`
    - **`lineItems`** *(array of subdocuments)*: `[{ description, hsnSacCode, quantity, unit, rate, amount, gstRate, cgst, sgst, igst, totalWithGst }]`
    - `subTotal`, `totalCgst`, `totalSgst`, `totalIgst`, `totalGst`, `grandTotal`, `roundOff`, `amountPaid`, `balanceDue`: `number`
    - `status`: `string` (`draft` | `sent` | `partially_paid` | `paid` | `overdue` | `cancelled`)
    - `invoiceDate`: `Timestamp | string`
    - `dueDate`: `Timestamp | string`
    - **`billerDetails`** *(subdocument)*: `{ name, gstin, address, stateCode, pan }`
    - **`recipientDetails`** *(subdocument)*: `{ name, gstin, address, state, stateCode }`
    - **`payments`** *(array of subdocuments)*: `[{ amount, paymentDate, mode, reference, notes }]`
    - `notes`, `termsConditions`: `string`
    - `createdBy`: `string`, `createdAt`: `Timestamp`, `updatedAt`: `Timestamp`

---

### 4.15 `expenses` (Month-Wise + Chunked + Category Rollup)
- **Path:** `expenses/{YYYY-MM}` (grouped by `expenseDate`) and `expenses/{YYYY-MM}/chunks/chunk_{NNN}`
- **Subcollections:** `chunks` (1)
- **Monthly Parent Fields (`expenses/{YYYY-MM}`):**
  - `month`, `year`, `activeChunkId`, `totalCount`, `totalAmount`, `categoryTotals: map<category, number>`, `byVehicle: map<vehicleId, map<category, number>>`, `chunkList`, `updatedAt`
- **Chunk Fields (`chunks/chunk_{NNN}`):** `chunkId`, `monthKey`, `recordCount`, `estimatedBytes`, `isFull`, `createdAt`, `updatedAt`, `records: map<expenseId, ExpenseRecord>`
  - `id`: `string` (`exp_{YYYYMM}_{shortId}`)
  - `expenseNumber`: `string` (`JBR-EXP-XXXXX`, from `counters/expenses`)
  - `category`: `string` (`fuel` | `diesel` | `toll` | `driver_salary` | `driver_allowance` | `driver_incentive` | `driver_advance` | `vehicle_maintenance` | `vehicle_repair` | `tyre` | `insurance_premium` | `rto_tax` | `permit_fees` | `loading_unloading` | `loading_charges` | `unloading_charges` | `office_rent` | `office_supplies` | `salary` | `bank_emi` | `kharchi` | `lump_sum` | `cap_short` | `miscellaneous` | `other`)
  - `amount`, `gstRate`, `gstAmount`, `totalAmount`: `number`
  - `gstApplicable`: `boolean`
  - `expenseDate`: `Timestamp`
  - `paymentMode`: `string` (`cash` | `bank_transfer` | `cheque` | `upi` | `credit_card` | `petty_cash` | `ccms` | `net_banking` | `other`)
  - `linkedTrip`, `linkedVehicle`, `linkedDriver`: `string | null`
  - `linkedTripNumber`, `linkedVehicleRegNo`, `linkedDriverName`: `string | null` *(denormalized)*
  - `vendor`, `description`, `notes`: `string`
  - `approvalStatus`: `string | null`
  - `odometer`, `startOdometer`, `endOdometer`, `fuelLitres`, `kmTravelled`: `number | null`
  - `paidBy`, `approvedBy`, `createdBy`: `string | null`
  - `paidByName`: `string | null` *(denormalized)*
  - `createdAt`, `updatedAt`: `Timestamp`

---

### 4.16 `ledgerEntries` (Month-Wise + Chunked + Account Rollup)
- **Path:** `ledgerEntries/{YYYY-MM}` (grouped by `transactionDate`) and `ledgerEntries/{YYYY-MM}/chunks/chunk_{NNN}`
- **Subcollections:** `chunks` (1)
- **Monthly Parent Fields (`ledgerEntries/{YYYY-MM}`):**
  - `month`, `year`, `fiscalYear`, `activeChunkId`, `totalCount`, `totalDebit`, `totalCredit`, `incomeByAccount: map<string, number>`, `expenseByAccount: map<string, number>`, `chunkList`, `updatedAt` *(lets `getProfitLoss` & `getTrialBalance` read **1 doc per month** instead of scanning all records!)*
- **Chunk Fields (`chunks/chunk_{NNN}`):** `records: map<entryId, LedgerEntryRecord>`
  - `id`: `string` (`led_{YYYYMM}_{shortId}`)
  - `entryNumber`: `string` (`JBR-JNL-XXXXXX`, from `counters/ledgerEntries`)
  - `entryType`: `string` (`income` | `expense` | `payment_received` | `payment_made` | `journal` | `adjustment`)
  - `debitAccount`, `creditAccount`: `string`
  - `debitAmt`, `creditAmt`, `amount`: `number`
  - `description`, `narration`: `string`
  - `transactionDate`: `Timestamp`
  - `financialMonth`: `number`, `fiscalYear`: `string`
  - `paymentMode`: `string` (`cash` | `bank_transfer` | `cheque` | `upi` | `other`)
  - `isCashExpense`: `boolean`
  - `referenceType`, `referenceId`, `referenceNumber`: `string | null`
  - `party`: `string | null` (ref → `customers`), `partyName`: `string | null` *(denormalized)*
  - `linkedVehicle`, `linkedDriver`, `vehicleNumber`: `string | null`
  - `verifiedBy`, `createdBy`, `createdByName`: `string | null`
  - `createdAt`, `updatedAt`: `Timestamp`

---

### 4.17 `ccLedgerEntries` (Month-Wise + Chunked)
- **Path:** `ccLedgerEntries/{YYYY-MM}` and `ccLedgerEntries/{YYYY-MM}/chunks/chunk_{NNN}`
- **Subcollections:** `chunks` (1)
- **Monthly Parent Fields:** `month`, `year`, `fiscalYear`, `activeChunkId`, `totalCount`, `totalDebit`, `totalCredit`, `chunkList`, `updatedAt`
- **Chunk Fields (`records: map<entryId, CCLedgerRecord>`):**
  - `id`: `string` (`cc_{YYYYMM}_{shortId}`)
  - `entryNumber`: `string` (`JBR-CC-XXXXXX`, from `counters/ccLedgerEntries`)
  - `transactionDate`: `Timestamp`, `financialMonth`: `number`, `fiscalYear`: `string`
  - `description`, `entryType` (`debit` | `credit`), `debitAmount`, `creditAmount`, `amount`, `paymentMode`, `reference`, `narration`
  - `createdBy`: `string | null`, `createdByName`: `string | null`, `createdAt`, `updatedAt`

---

### 4.18 `mileageLogs` (Month-Wise + Chunked)
- **Path:** `mileageLogs/{YYYY-MM}` and `mileageLogs/{YYYY-MM}/chunks/chunk_{NNN}`
- **Subcollections:** `chunks` (1)
- **Monthly Parent Fields:** `month`, `year`, `activeChunkId`, `totalCount`, `byVehicle: map<vehicleId, { totalKm, totalFuelLitres, totalCost, logCount }>`, `chunkList`, `updatedAt`
- **Chunk Fields (`records: map<logId, MileageLogRecord>`):**
  - `id`: `string` (`mil_{YYYYMM}_{shortId}`)
  - `vehicle`: `string` (ref → `vehicles`), `vehicleRegNo`: `string` *(denormalized)*
  - `date`: `string` (`YYYY-MM-DD`)
  - `fuelLitres`, `kmTravelled`, `averageKmPerLitre`, `startOdometer`, `endOdometer`, `costPerLitre`, `totalCost`: `number`
  - `notes`: `string`, `source`: `string | null` (`expense` | `manual`), `sourceId`: `string | null`
  - `createdBy`: `string`, `createdAt`, `updatedAt`

---

### 4.19 `enquiries` (Individual Docs — External Website Form)
- **Path:** `enquiries/{enquiryId}`
- **Subcollections:** None | **Subdocuments:** None
- **Fields:** `id`, `fullName`, `name`, `email`, `phone`, `company`, `message`, `status` (`new` | `contacted` | `completed` | `dismissed`), `createdAt`, `updatedAt`
- **Optimization:** Query with `.orderBy('createdAt', 'desc').limit(50)` instead of `Enquiry.find({})`.

---

### 4.20 `systemSummaries` (Pre-Computed Hot Summary Documents)
- **Purpose:** Eliminates 14-way dashboard scans, cross-month active trip scans, unpaid invoice scans, and 30-day alert scans.

| Document | Contents | Updated When | Reads Saved |
|---|---|---|---|
| `systemSummaries/dashboard` | `fleet: { total, active, inTransit, maintenance, idle, statusBreakdown }`, `monthlyRevenue: map<YYYY-MM, { revenue, expenses, tripCount }>`, `topCustomers: map<customerId, { companyName, category, totalRevenue, tripCount }>`, `plantWiseActive: map<plant, { plantId, tripCount, loadingAmount, vehicles[] }>`, `entities: { drivers, customers }`, `recentTripIds: array` | On Trip, Expense, Invoice, Vehicle, Driver, Customer write | Replaces **14 full scans → 1 read** |
| `systemSummaries/activeTrips` | `trips: map<tripId, { id, tripNumber, status, vehicle, vehicleRegNo, driver, driverName, customer, customerName, pickupPlant, pickupPlantId, origin, destination, scheduledDeparture, freightAmount, monthKey, chunkId }>` | On Trip create/status change (removed when `completed` or `cancelled`) | **1 read** for live fleet/trip tracking |
| `systemSummaries/outstandingInvoices` | `totalOutstanding`, `count`, `invoices: map<invoiceId, { id, invoiceNumber, customer, customerName, grandTotal, amountPaid, balanceDue, dueDate, status, monthKey, chunkId }>` | On Invoice create/payment/status change (removed when `paid` or `cancelled`) | **1 read** for Dashboard & Customer Outstanding |
| `systemSummaries/alerts` | `dueMaintenance: array<{ vehicleId, regNo, maintenanceType, nextDueDate }>` *(Note: vehicle doc & driver license expiry are computed live in 2 reads from `vehicles/shard_000` + `drivers/shard_000` so date-based countdowns never go stale)* | Updated on Maintenance write | **1 read** for fleet maintenance due alerts |

---

### 4.21 `recordIndex` & `counters` (Compact Sharded Indexes & Atomic Sequences)

#### `recordIndex` (Sharded Maps — ~8,000 entries per 400 KB doc)
| Document | Purpose | Structure |
|---|---|---|
| `recordIndex/erv_shard_{NNN}` | O(1) duplicate `ervNumber` check without scanning monthly trip chunks | `entries: map<ervNumber, "YYYY-MM|chunk_000|tripId">` |
| `recordIndex/invoiceNo_shard_{NNN}` | O(1) duplicate `invoiceNumber` check | `entries: map<invoiceNumber, "YYYY-MM|chunk_000|invoiceId">` |
| `recordIndex/freightRates` | Direct `rateId → plantId` lookup for `PUT/DELETE /freight-master/:id` | `entries: map<rateId, "plantId|chunkId">` |
| `recordIndex/legacy_{col}_{NNN}` | Fallback ONLY for migrated records whose IDs don't embed `YYYYMM` | `entries: map<legacyId, "YYYY-MM|chunk_NNN">` |

> **Self-Describing ID Convention (Zero-Read Partition Routing):**
> All newly created time-partitioned records encode `{YYYYMM}` directly in their ID:
> `trip_202604_a1b2c3d4`, `inv_202604_a1b2c3d4`, `exp_202604_a1b2c3d4`, `led_202604_a1b2c3d4`, `cc_202604_a1b2c3d4`, `dle_202604_a1b2c3d4`, `mil_202604_a1b2c3d4`, `fal_202604_a1b2c3d4`.
> Any `:id` lookup parses `YYYY-MM` in memory (**0 index reads**) and directly reads `{collection}/{YYYY-MM}`!

#### `counters` (Atomic `FieldValue.increment(1)` — Eliminates `countDocuments()`)
| Document | Fields |
|---|---|
| `counters/drivers` | `{ "seq": 23 }` |
| `counters/customers` | `{ "seq": 10 }` |
| `counters/trips` | `{ "byMonth": { "202604": 124 } }` |
| `counters/invoices` | `{ "byFy": { "26-27": 48 }, "byIoclCustomer": { "cust_iocl_001": 12 } }` |
| `counters/expenses` | `{ "seq": 1842 }` |
| `counters/ledgerEntries` | `{ "seq": 942 }` |
| `counters/ccLedgerEntries` | `{ "seq": 135 }` |

---

## 5. Concrete JSON Examples (Key Structures)

### 5.1 `vehicles/metadata` & `vehicles/shard_000`
```json
// vehicles/metadata
{
  "totalRecords": 42,
  "activeCount": 40,
  "shardCount": 1,
  "activeShardId": "shard_000",
  "shardBytes": { "shard_000": 88400 },
  "index": {
    "veh_gj04aw7335": "shard_000"
  },
  "updatedAt": "2026-04-20T10:30:00.000Z"
}
```
```json
// vehicles/shard_000
{
  "shardId": "shard_000",
  "recordCount": 42,
  "estimatedBytes": 88400,
  "isFull": false,
  "updatedAt": "2026-04-20T10:30:00.000Z",
  "records": {
    "veh_gj04aw7335": {
      "id": "veh_gj04aw7335",
      "registrationNumber": "GJ-04-AW-7335",
      "vehicleType": "truck",
      "make": "Tata",
      "model": "Signa 4825.T",
      "year": 2022,
      "capacity": { "value": 30, "unit": "tons" },
      "fuelType": "diesel",
      "status": "in_transit",
      "isActive": true,
      "odometerReading": 98400,
      "latestOdometer": 145550,
      "currentDriver": "drv_001",
      "currentDriverName": "Ramesh Kumar",
      "assignedPlant": "plant_sanand",
      "currentLocation": "Sanand Plant",
      "emiAmount": 14500,
      "emiEndDate": "2028-07-10T00:00:00.000Z",
      "loanClosingDate": "2028-07-10T00:00:00.000Z",
      "lastServiceDate": "2026-04-02T00:00:00.000Z",
      "nextServiceDue": "2026-07-02T00:00:00.000Z",
      "fuelStats": { "totalKm": 526, "totalFuelLitres": 130, "avgMileage": 4.05, "lastLogDate": "2026-04-21" },
      "documents": {
        "rc": { "number": "RC-GJ-04-AW-7335", "expiryDate": "2037-12-31T00:00:00.000Z", "fileUrl": "https://storage.googleapis.com/jb-roadlines.firebasestorage.app/vehicles/rc/rc_7335.pdf" },
        "insurance": { "policyNumber": "INS-7335-26", "provider": "HDFC Ergo", "expiryDate": "2026-07-12T00:00:00.000Z", "fileUrl": null }
      },
      "notes": "Sanand LPG cylinder carrier",
      "createdBy": "u_admin_001",
      "createdAt": "2026-01-10T08:00:00.000Z",
      "updatedAt": "2026-04-20T10:30:00.000Z"
    }
  }
}
```

### 5.2 `driverAttendances/2026-04` & `days/2026-04-20`
```json
// driverAttendances/2026-04
{
  "month": 4,
  "year": 2026,
  "totalDriversMarked": 2,
  "updatedAt": "2026-04-20T08:10:00.000Z",
  "summary": {
    "drv_001": { "present": 18, "absent": 1, "half_day": 1, "paid_leave": 0, "totalWorkingDays": 18.5 }
  }
}
```
```json
// driverAttendances/2026-04/days/2026-04-20
{
  "date": "2026-04-20T00:00:00.000Z",
  "dateStr": "2026-04-20",
  "markedCount": 1,
  "updatedAt": "2026-04-20T08:10:00.000Z",
  "records": {
    "drv_001": {
      "id": "att_20260420_drv_001",
      "driver": "drv_001",
      "driverName": "Ramesh Kumar",
      "date": "2026-04-20T00:00:00.000Z",
      "status": "present",
      "markedBy": "u_admin_001",
      "markedByName": "Admin User",
      "createdAt": "2026-04-20T08:10:00.000Z",
      "updatedAt": "2026-04-20T08:10:00.000Z"
    }
  }
}
```

### 5.3 `trips/2026-04` & `trips/2026-04/chunks/chunk_000`
```json
// trips/2026-04
{
  "month": 4,
  "year": 2026,
  "activeChunkId": "chunk_000",
  "totalCount": 1,
  "chunkList": ["chunk_000"],
  "stats": {
    "totalFreight": 14655,
    "totalExpenses": 1500,
    "byStatus": { "completed": 1 },
    "byPlant": { "Sanand Plant": { "plantId": "plant_sanand", "tripCount": 1, "freightAmount": 14655 } },
    "byCustomer": { "cust_iocl_001": { "companyName": "M/S.INDIAN OIL CORPORATION LIMITED", "tripCount": 1, "freightAmount": 14655 } },
    "byDriver": { "drv_001": { "tripCount": 1, "totalKm": 241 } },
    "byVehicle": { "veh_gj04aw7335": { "tripCount": 1, "freightAmount": 14655, "loadingAmount": 550, "unloadingAmount": 450 } }
  },
  "updatedAt": "2026-04-20T19:00:00.000Z"
}
```
```json
// trips/2026-04/chunks/chunk_000
{
  "chunkId": "chunk_000",
  "monthKey": "2026-04",
  "recordCount": 1,
  "estimatedBytes": 1480,
  "isFull": false,
  "createdAt": "2026-04-20T08:45:00.000Z",
  "updatedAt": "2026-04-20T19:00:00.000Z",
  "records": {
    "trip_202604_a1b2c3d4": {
      "id": "trip_202604_a1b2c3d4",
      "tripNumber": "JBR-TRIP-202604-0001",
      "ervNumber": "ERV-2026-4410",
      "vehicle": "veh_gj04aw7335",
      "vehicleRegNo": "GJ-04-AW-7335",
      "driver": "drv_001",
      "driverName": "Ramesh Kumar",
      "customer": "cust_iocl_001",
      "customerName": "M/S.INDIAN OIL CORPORATION LIMITED",
      "invoice": "inv_202604_e5f6g7h8",
      "pickupPlant": "Sanand Plant",
      "pickupPlantId": "plant_sanand",
      "destinationAgency": "AKSHAR GAS",
      "destinationAgencyId": "fm_akshar_gas",
      "origin": { "city": "Sanand Plant", "state": "Gujarat", "address": "Pickup Station" },
      "destination": { "city": "AKSHAR GAS", "state": "Gujarat", "address": "Delivery Depot" },
      "tripType": "FTL",
      "scheduledDeparture": "2026-04-20T09:00:00.000Z",
      "actualDeparture": "2026-04-20T10:15:00.000Z",
      "actualArrival": "2026-04-20T18:45:00.000Z",
      "distanceKm": 234,
      "actualKm": 241,
      "status": "completed",
      "loadingAmount": 550,
      "unloadingAmount": 450,
      "loadingPriceType": "525",
      "customLoadingPrice": 0,
      "cargo": { "description": "LPG Cylinders", "quantity": 525, "quantityUnit": "cylinders", "weight": 18.5, "weightUnit": "tons", "value": 950000, "cylinder5kg": 0, "cylinder10kg": 0, "cylinder14_2kg": 0, "cylinder19kg": 0 },
      "freight": { "amount": 14655, "advancePaid": 1500, "balanceDue": 13155, "paymentMode": "bank_transfer", "isCustomFreight525": false, "masterFreight525": 14655, "customFreight525Amount": null },
      "expenses": [
        { "_id": "texp_001", "type": "kharchi", "category": "kharchi", "amount": 1500, "description": "Trip kharchi", "paidAt": "2026-04-20T10:30:00.000Z" }
      ],
      "remarks": "Delivered on schedule",
      "notes": "",
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-20T08:45:00.000Z",
      "updatedAt": "2026-04-20T19:00:00.000Z"
    }
  }
}
```

### 5.4 `systemSummaries/dashboard`
```json
{
  "fleet": {
    "total": 42,
    "active": 24,
    "inTransit": 14,
    "maintenance": 2,
    "idle": 12,
    "statusBreakdown": { "in_transit": 14, "available": 12, "active": 12, "maintenance": 2, "idle": 2 }
  },
  "entities": { "drivers": 48, "customers": 12 },
  "monthlyMetrics": {
    "2026-04": { "tripCount": 184, "completedCount": 170, "revenue": 2845000, "expenses": 1420000 }
  },
  "topCustomers": {
    "cust_iocl_001": { "companyName": "M/S.INDIAN OIL CORPORATION LIMITED", "category": "premium", "totalRevenue": 1850000, "tripCount": 120 }
  },
  "updatedAt": "2026-04-20T19:00:00.000Z"
}
```

---

## 6. Chunking, 1 MiB Safety & Write-Efficiency Rules

1. **Strict 400 KB Soft Cap (1 MiB Hard Limit Protection):**
   - Firestore's hard limit is **1,048,576 bytes (1 MiB)** including field names + metadata overhead (~15–20%).
   - Every chunked/sharded document tracks `estimatedBytes = Buffer.byteLength(JSON.stringify(doc), 'utf8')`.
   - **Rule:** Before inserting a record into `chunk_NNN` or `shard_NNN`, check `currentBytes + newRecordBytes > 409600` (400 KB). If exceeded, atomically mark `isFull = true` and create `chunk_{NNN+1}` / `shard_{NNN+1}` inside a Firestore Transaction.
2. **O(1) Field-Level Updates (Dot Notation):**
   - Never rewrite the entire `records` map on an update. Use Firestore dot-notation updates:
     `chunkRef.update({ [`records.${recordId}.status`]: 'completed', updatedAt: new Date() })`.
3. **Inline-First Pattern (`plantDocuments`, `vehicleMaintenances`, `freightMasters`, `driverSettlements`, `invoices`):**
   - Store `records` / `rates` / `documents` **directly on the parent document** while `estimatedBytes <= 409600`. Only spill to `chunks/` if a single plant/vehicle/month ever exceeds 400 KB. Saves 1 extra hop on 99% of reads.
4. **No Full-Collection Fallbacks:**
   - Delete `isSmallCollection` full-scan logic from `firestoreHelper.js`. All list views must read either a single shard (`vehicles`, `drivers`, `customers`, `plants`), a specific entity (`freightMasters/{plantId}`, `plantDocuments/{plantId}`, `vehicleMaintenances/{vehicleId}`), a requested month (`{YYYY-MM}/chunks`), or a `systemSummaries/*` doc.
5. **Zero `.populate()` N+1 Queries:**
   - Store lightweight denormalized display fields (`vehicleRegNo`, `driverName`, `customerName`, `createdByName`) on operational records. Only update them if a master name/regNo changes (rare).
6. **Batch / Transaction Coalescing:**
   - When creating a trip + updating driver/vehicle + updating `systemSummaries/dashboard` + `systemSummaries/activeTrips` + `trips/{YYYY-MM}` stats, use a single `db.runTransaction` or `db.batch()` (counting as 1 atomic unit, keeping summary counters consistent).

---

## 7. Read / Write Optimization Impact (Old vs Final)

| Operation | Old DB (`firestoreHelper.js`) | Final Optimized Structure | Reduction |
|---|---:|---:|---:|
| **Open Dashboard (`GET /dashboard`)** | ~1,500 – 5,000+ reads (14 full scans + populates) | **4 reads** (`systemSummaries/dashboard`, `activeTrips`, `outstandingInvoices`, `alerts`) | **~99.8% fewer reads** |
| **Load Fleet / Drivers / Customers / Plants** | 100 – 400 reads (+ populates) | **1–2 reads per module** (1 shard + metadata) | **~98% fewer reads** |
| **Monthly Attendance Summary (`GET /driver-attendance/summary`)** | 900 – 3,000 reads | **2 reads** (`driverAttendances/{YYYY-MM}` + `drivers/shard_000`) | **~99.9% fewer reads** |
| **Today Attendance Check (`createTrip` / `today-status`)** | 100 – 300 reads | **2 reads** (`days/{YYYY-MM-DD}` + `drivers/shard_000`) | **~99% fewer reads** |
| **Trip List (1 month + vehicle/driver/customer names)** | 300 – 1,500 reads (full scan + N×3 populates) | **1–2 reads** (`trips/{YYYY-MM}/chunks/chunk_000`, 0 populates) | **~99.8% fewer reads** |
| **Create Record (ID Generation)** | Full collection scan (`countDocuments()`) per write | **1 counter increment** (`counters/{col}`) | **~99.9% fewer reads** |
| **Driver Dashboard / Settlement Calc** | 1,000 – 5,000 reads (`aggregate` full scan) | **3 reads** (`drivers/shard_000`, `driverAttendances/{YYYY-MM}`, `driverLedgerEntries/{YYYY-MM}`) | **~99.8% fewer reads** |
| **Vehicle Profitability Report (`GET /finance/vehicle-profitability`)** | 2,000 – 10,000+ reads (all trips + expenses + drivers) | **1 read/month** (`trips/{YYYY-MM}` + `expenses/{YYYY-MM}` parent rollups) | **~99.5% fewer reads** |
| **Check Duplicate ERV / Invoice No.** | Full collection scan | **1 read** (`recordIndex/erv_shard_000`) | **~99.9% fewer reads** |

**Estimated Overall Impact:** Workload that previously consumed **1.2 million reads in 3–4 hours** drops to **~5,000 – 15,000 reads over the same 3–4 hour window** (>98.5%–99% reduction, comfortably inside Firebase Spark/Blaze low-cost limits).
