# JBRoadLines – Optimized Firestore Database Structure

## 1. Complete Firestore Hierarchy

```text
firestore/
  users/
    {userId}

  vehicles/
    {vehicleId}
      maintenance/
        {maintenanceId}

  drivers/
    {driverId}

  customers/
    {customerId}

  plants/
    {plantId}
      documents/
        {documentId}

  freightMasters/
    {plantId}
      chunks/                         (created only if rates map > ~400 KB)
        chunk_000
        chunk_001

  freightAuditLogs/
    {YYYY-MM}
      chunks/
        chunk_000
        chunk_001

  driverAttendances/
    {YYYY-MM}
      days/
        {YYYY-MM-DD}

  driverSettlements/
    {YYYY-MM}
      chunks/                         (created only if records map > ~400 KB)
        chunk_000
        chunk_001

  driverLedgerEntries/
    {YYYY-MM}
      chunks/
        chunk_000
        chunk_001

  trips/
    {tripId}

  invoices/
    {invoiceId}

  expenses/
    {YYYY-MM}
      chunks/
        chunk_000
        chunk_001

  ledgerEntries/
    {YYYY-MM}
      chunks/
        chunk_000
        chunk_001

  ccLedgerEntries/
    {YYYY-MM}
      chunks/
        chunk_000
        chunk_001

  mileageLogs/
    {YYYY-MM}
      chunks/
        chunk_000
        chunk_001

  enquiries/
    {enquiryId}

  freightRateIndex/
    {rateId}

  expenseIndex/
    {expenseId}

  ledgerIndex/
    {entryId}

  ccLedgerIndex/
    {entryId}

  driverLedgerIndex/
    {entryId}

  mileageIndex/
    {logId}

  counters/
    drivers
    customers
    trips
    invoices
    expenses
    ledgerEntries
    ccLedgerEntries

firebase-storage/
  attachments/{filename}
  vehicles/{docType}/{uuid}.{ext}
  drivers/{docType}/{uuid}.{ext}
  maintenance/{uuid}.{ext}
  plants/{uuid}.{ext}
```

---

## 2. Complete Collection Structures

### 2.1 `users`
- **Document ID Pattern:** `{userId}` (UUID v4 or legacy ObjectId string)
- **Subcollections:** None
- **Fields:**
  - `id`: `string`
  - `name`: `string`
  - `email`: `string`
  - `password`: `string` (bcrypt hash)
  - `role`: `string` (`superadmin` | `admin` | `manager` | `accountant` | `dispatcher` | `driver` | `viewer`)
  - `phone`: `string`
  - `avatar`: `string | null`
  - `isActive`: `boolean`
  - `lastLogin`: `Timestamp | number | null`
  - `resetPasswordToken`: `string | null`
  - `resetPasswordExpire`: `number | null`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 2.2 `vehicles`
- **Document ID Pattern:** `{vehicleId}` (UUID v4 or legacy ObjectId string)
- **Subcollections:** `maintenance`
- **Fields:**
  - `id`: `string`
  - `registrationNumber`: `string`
  - `vehicleType`: `string` (`truck` | `trailer` | `tanker` | `mini-truck` | `container` | `pickup` | `lcv` | `other`)
  - `make`: `string`
  - `model`: `string`
  - `year`: `number`
  - `capacity`: `map`
    - `value`: `number`
    - `unit`: `string`
  - `fuelType`: `string` (`diesel` | `petrol` | `cng` | `electric` | `hybrid`)
  - `status`: `string` (`active` | `in_transit` | `maintenance` | `idle` | `retired` | `available` | `on-trip` | `inactive`)
  - `isActive`: `boolean`
  - `odometerReading`: `number`
  - `latestOdometer`: `number | null`
  - `currentDriver`: `string | null` (ref → `drivers`)
  - `assignedDriver`: `string | null` (ref → `drivers`, legacy alias)
  - `assignedPlant`: `string | null` (ref → `plants`)
  - `currentLocation`: `string`
  - `plant`: `string | null` (legacy alias)
  - `emiAmount`: `number`
  - `emiEndDate`: `Timestamp | null`
  - `loanClosingDate`: `Timestamp | string | null`
  - `lastServiceDate`: `Timestamp | string | null`
  - `nextServiceDue`: `Timestamp | string | null`
  - `notes`: `string`
  - `documents`: `map`
    - `rc`: `map` `{ number?: string, expiryDate?: Timestamp | string | null, fileUrl?: string | null, url?: string | null }`
    - `insurance`: `map` `{ policyNumber?: string, provider?: string, expiryDate?: Timestamp | string | null, fileUrl?: string | null, url?: string | null }`
    - `fitness`: `map` `{ certificateNumber?: string, expiryDate?: Timestamp | string | null, fileUrl?: string | null, url?: string | null }`
    - `pollution`: `map` `{ certificateNumber?: string, expiryDate?: Timestamp | string | null, fileUrl?: string | null, url?: string | null }`
    - `permit`: `map` `{ number?: string, expiryDate?: Timestamp | string | null, fileUrl?: string | null, url?: string | null }`
    - `nationalPermit`: `map` `{ number?: string | null, expiryDate?: Timestamp | string | null, fileUrl?: string | null }`
    - `statePermit`: `map` `{ number?: string | null, expiryDate?: Timestamp | string | null, fileUrl?: string | null }`
    - `roadTax`: `map` `{ number?: string | null, expiryDate?: Timestamp | string | null, fileUrl?: string | null, url?: string | null }`
    - `lifetimeTax`: `map` `{ number?: string | null, expiryDate?: Timestamp | string | null, fileUrl?: string | null }`
    - `cll`: `map` `{ number?: string | null, expiryDate?: Timestamp | string | null, fileUrl?: string | null }`
    - `loanClosing`: `map` `{ number?: string | null, amount?: number | null, expiryDate?: Timestamp | string | null, fileUrl?: string | null }`
    - `cylinderInsurance`: `map` `{ policyNumber?: string | null, provider?: string | null, expiryDate?: Timestamp | string | null, fileUrl?: string | null }`
    - `speedGovernor`: `map` `{ number?: string | null, fileUrl?: string | null }`
    - `absCertificate`: `map` `{ number?: string | null, fileUrl?: string | null }`
  - `createdBy`: `string` (ref → `users`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

#### 2.2.1 Subcollection: `vehicles/{vehicleId}/maintenance`
- **Parent Collection:** `vehicles/{vehicleId}`
- **Document ID Pattern:** `{maintenanceId}` (UUID v4 or legacy ObjectId string)
- **Fields:**
  - `id`: `string`
  - `vehicle`: `string` (ref → `vehicles`)
  - `maintenanceType`: `string`
  - `serviceDate`: `Timestamp | string`
  - `nextDueDate`: `Timestamp | string | null`
  - `remarks`: `string`
  - `attachment`: `string | null` (Firebase Storage URL)
  - `createdBy`: `string` (ref → `users`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 2.3 `drivers`
- **Document ID Pattern:** `{driverId}` (UUID v4 or legacy ObjectId string)
- **Subcollections:** None
- **Fields:**
  - `id`: `string`
  - `employeeId`: `string` (`JBR-DRV-XXXX`)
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
  - `profileImage`: `string | null` (legacy alias)
  - `employmentType`: `string` (`permanent` | `contractual` | `temporary`)
  - `joiningDate`: `Timestamp | string | null`
  - `status`: `string` (`available` | `on_trip` | `on-trip` | `on_leave` | `inactive` | `active`)
  - `isActive`: `boolean`
  - `currentVehicle`: `string | null` (ref → `vehicles`)
  - `monthlyAdvance`: `number`
  - `outstandingBalance`: `number`
  - `totalTrips`: `number`
  - `totalKms`: `number`
  - `rating`: `number`
  - `notes`: `string`
  - `address`: `map`
    - `street`: `string`
    - `city`: `string`
    - `state`: `string`
    - `pincode`: `string`
  - `salary`: `map`
    - `base`: `number`
    - `dailyAllowance`: `number`
    - `perDay`: `number`
    - `perKm`: `number`
    - `perTrip`: `number`
  - `bankDetails`: `map`
    - `accountNumber`: `string`
    - `ifscCode`: `string`
    - `bankName`: `string`
    - `accountHolderName`: `string`
  - `documents`: `map`
    - `aadhar`: `map` `{ number?: string, fileUrl?: string | null, url?: string | null }`
    - `pan`: `map` `{ number?: string, fileUrl?: string | null, url?: string | null }`
    - `drivingLicense`: `map` `{ number?: string, fileUrl?: string | null }`
    - `license`: `map` `{ url?: string | null }` (legacy alias)
    - `driverPhoto`: `map` `{ fileUrl?: string | null }`
    - `gForm`: `map` `{ number?: string | null, issueDate?: string | null, expiryDate?: string | null, fileUrl?: string | null }`
    - `hzghForm`: `map` `{ number?: string | null, issueDate?: string | null, expiryDate?: string | null, fileUrl?: string | null }`
    - `policeVerification`: `map` `{ number?: string | null, issueDate?: string | null, expiryDate?: string | null, fileUrl?: string | null }`
    - `trainingCard`: `map` `{ number?: string | null, issueDate?: string | null, expiryDate?: string | null, fileUrl?: string | null }`
  - `createdBy`: `string` (ref → `users`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 2.4 `customers`
- **Document ID Pattern:** `{customerId}` (UUID v4 or legacy ObjectId string)
- **Subcollections:** None
- **Fields:**
  - `id`: `string`
  - `customerId`: `string` (`JBR-CUST-XXXX`)
  - `companyName`: `string`
  - `contactPerson`: `string`
  - `phone`: `string`
  - `alternatePhone`: `string | null`
  - `email`: `string | null`
  - `gstin`: `string | null`
  - `pan`: `string | null`
  - `billingAddress`: `map`
    - `street`: `string`
    - `city`: `string`
    - `state`: `string`
    - `pincode`: `string`
    - `country`: `string`
  - `shippingAddress`: `map | null`
    - `street`: `string`
    - `city`: `string`
    - `state`: `string`
    - `pincode`: `string`
    - `country`: `string`
  - `category`: `string` (`regular` | `premium` | `occasional` | `new` | `blacklisted`)
  - `creditLimit`: `number`
  - `paymentTerms`: `number`
  - `leadSource`: `string`
  - `outstandingBalance`: `number`
  - `totalBusiness`: `number`
  - `notes`: `string`
  - `isActive`: `boolean`
  - `createdBy`: `string` (ref → `users`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 2.5 `plants`
- **Document ID Pattern:** `{plantId}` (UUID v4 or legacy ObjectId string)
- **Subcollections:** `documents`
- **Fields:**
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

#### 2.5.1 Subcollection: `plants/{plantId}/documents`
- **Parent Collection:** `plants/{plantId}`
- **Document ID Pattern:** `{documentId}` (UUID v4 or legacy ObjectId string)
- **Fields:**
  - `id`: `string`
  - `plantId`: `string` (ref → `plants`)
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

### 2.6 `freightMasters`
- **Document ID Pattern:** `{plantId}` (ref → `plants`)
- **Subcollections:** `chunks` (overflow only when `estimatedBytes > 409600`)
- **Parent Document Fields (`freightMasters/{plantId}`):**
  - `plantId`: `string` (ref → `plants`)
  - `plantName`: `string`
  - `rateCount`: `number`
  - `estimatedBytes`: `number`
  - `chunked`: `boolean`
  - `activeChunkId`: `string | null`
  - `chunkList`: `array<string>`
  - `updatedAt`: `Timestamp`
  - `rates`: `map<rateId, RateRecord>` (used inline while `chunked == false`)
    - `id`: `string`
    - `destinationName`: `string`
    - `pickupPlant`: `string` (ref → `plants`)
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
    - `createdBy`: `string` (ref → `users`)
    - `updatedBy`: `string` (ref → `users`)
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

#### 2.6.1 Subcollection: `freightMasters/{plantId}/chunks`
- **Parent Collection:** `freightMasters/{plantId}`
- **Document ID Pattern:** `chunk_{NNN}` (`chunk_000`, `chunk_001`, ...)
- **Chunk Target Size:** ~400 KB (`409,600` bytes serialized)
- **Fields:**
  - `chunkId`: `string`
  - `plantId`: `string`
  - `recordCount`: `number`
  - `estimatedBytes`: `number`
  - `isFull`: `boolean`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
  - `records`: `map<rateId, RateRecord>` (same schema as `rates` above)

---

### 2.7 `freightAuditLogs`
- **Document ID Pattern:** `{YYYY-MM}` (grouped by `timestamp`)
- **Subcollections:** `chunks`
- **Monthly Parent Fields (`freightAuditLogs/{YYYY-MM}`):**
  - `month`: `number`
  - `year`: `number`
  - `activeChunkId`: `string`
  - `totalCount`: `number`
  - `chunkList`: `array<string>`
  - `updatedAt`: `Timestamp`

#### 2.7.1 Subcollection: `freightAuditLogs/{YYYY-MM}/chunks`
- **Parent Collection:** `freightAuditLogs/{YYYY-MM}`
- **Document ID Pattern:** `chunk_{NNN}`
- **Chunk Target Size:** ~400 KB (`409,600` bytes serialized)
- **Fields:**
  - `chunkId`: `string`
  - `monthKey`: `string` (`YYYY-MM`)
  - `recordCount`: `number`
  - `estimatedBytes`: `number`
  - `isFull`: `boolean`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
  - `records`: `map<logId, AuditLogRecord>`
    - `id`: `string`
    - `freightMaster`: `string` (ref → `rateId` in `freightMasters`)
    - `plantId`: `string` (ref → `plants`)
    - `destinationName`: `string`
    - `changedField`: `string`
    - `previousValue`: `any`
    - `newValue`: `any`
    - `userName`: `string`
    - `updatedBy`: `string` (ref → `users`)
    - `timestamp`: `Timestamp`
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

---

### 2.8 `driverAttendances`
- **Document ID Pattern:** `{YYYY-MM}`
- **Subcollections:** `days`
- **Monthly Parent Fields (`driverAttendances/{YYYY-MM}`):**
  - `month`: `number`
  - `year`: `number`
  - `totalDriversMarked`: `number`
  - `updatedAt`: `Timestamp`
  - `summary`: `map<driverId, DriverMonthlyAttendanceSummary>`
    - `present`: `number`
    - `absent`: `number`
    - `half_day`: `number`
    - `paid_leave`: `number`
    - `totalWorkingDays`: `number`

#### 2.8.1 Subcollection: `driverAttendances/{YYYY-MM}/days`
- **Parent Collection:** `driverAttendances/{YYYY-MM}`
- **Document ID Pattern:** `{YYYY-MM-DD}`
- **Fields:**
  - `date`: `Timestamp` (UTC midnight)
  - `dateStr`: `string` (`YYYY-MM-DD`)
  - `markedCount`: `number`
  - `updatedAt`: `Timestamp`
  - `records`: `map<driverId, AttendanceRecord>`
    - `id`: `string`
    - `driver`: `string` (ref → `drivers`)
    - `date`: `Timestamp`
    - `status`: `string` (`present` | `absent` | `half_day` | `paid_leave`)
    - `markedBy`: `string` (ref → `users`)
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

---

### 2.9 `driverSettlements`
- **Document ID Pattern:** `{YYYY-MM}`
- **Subcollections:** `chunks` (overflow only if `estimatedBytes > 409600`)
- **Monthly Parent Fields (`driverSettlements/{YYYY-MM}`):**
  - `month`: `number`
  - `year`: `number`
  - `settledCount`: `number`
  - `estimatedBytes`: `number`
  - `chunked`: `boolean`
  - `activeChunkId`: `string | null`
  - `chunkList`: `array<string>`
  - `updatedAt`: `Timestamp`
  - `records`: `map<driverId, SettlementRecord>` (used inline while `chunked == false`)
    - `id`: `string`
    - `driver`: `string` (ref → `drivers`)
    - `month`: `number`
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
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

#### 2.9.1 Subcollection: `driverSettlements/{YYYY-MM}/chunks`
- **Parent Collection:** `driverSettlements/{YYYY-MM}`
- **Document ID Pattern:** `chunk_{NNN}`
- **Chunk Target Size:** ~400 KB (`409,600` bytes serialized)
- **Fields:**
  - `chunkId`: `string`
  - `monthKey`: `string`
  - `recordCount`: `number`
  - `estimatedBytes`: `number`
  - `isFull`: `boolean`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
  - `records`: `map<driverId, SettlementRecord>`

---

### 2.10 `driverLedgerEntries`
- **Document ID Pattern:** `{YYYY-MM}` (grouped by `transactionDate`)
- **Subcollections:** `chunks`
- **Monthly Parent Fields (`driverLedgerEntries/{YYYY-MM}`):**
  - `month`: `number`
  - `year`: `number`
  - `activeChunkId`: `string`
  - `totalCount`: `number`
  - `chunkList`: `array<string>`
  - `driverTotals`: `map<driverId, DriverLedgerMonthTotals>`
    - `totalCredits`: `number`
    - `totalDebits`: `number`
    - `byEntryType`: `map<string, number>`
  - `updatedAt`: `Timestamp`

#### 2.10.1 Subcollection: `driverLedgerEntries/{YYYY-MM}/chunks`
- **Parent Collection:** `driverLedgerEntries/{YYYY-MM}`
- **Document ID Pattern:** `chunk_{NNN}`
- **Chunk Target Size:** ~400 KB (`409,600` bytes serialized)
- **Fields:**
  - `chunkId`: `string`
  - `monthKey`: `string`
  - `recordCount`: `number`
  - `estimatedBytes`: `number`
  - `isFull`: `boolean`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
  - `records`: `map<entryId, DriverLedgerEntryRecord>`
    - `id`: `string`
    - `driver`: `string` (ref → `drivers`)
    - `entryType`: `string` (`salary` | `daily_allowance` | `incentive` | `advance` | `kharchi` | `loading_charges` | `unloading_charges` | `payout` | `other_expense`)
    - `type`: `string` (`credit` | `debit`)
    - `amount`: `number`
    - `description`: `string`
    - `transactionDate`: `Timestamp`
    - `referenceType`: `string | null` (`DriverSettlement` | `Expense` | `Trip`)
    - `referenceId`: `string | null`
    - `referenceNumber`: `string | null`
    - `createdBy`: `string` (ref → `users`)
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

---

### 2.11 `trips`
- **Document ID Pattern:** `{tripId}` (UUID v4 or legacy ObjectId string)
- **Subcollections:** None
- **Fields:**
  - `id`: `string`
  - `tripNumber`: `string` (`JBR-TRIP-YYYYMM-XXXX`)
  - `ervNumber`: `string`
  - `vehicle`: `string | null` (ref → `vehicles`)
  - `driver`: `string | null` (ref → `drivers`)
  - `customer`: `string | null` (ref → `customers`)
  - `invoice`: `string | null` (ref → `invoices`)
  - `pickupPlant`: `string`
  - `pickupPlantId`: `string | null` (ref → `plants`)
  - `destinationAgency`: `string`
  - `destinationAgencyId`: `string | null` (ref → `rateId` in `freightMasters`)
  - `origin`: `map`
    - `city`: `string`
    - `state`: `string`
    - `address`: `string`
  - `destination`: `map`
    - `city`: `string`
    - `state`: `string`
    - `address`: `string`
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
  - `totalBusinessTilDate`: `number | null`
  - `cargo`: `map`
    - `description`: `string`
    - `quantity`: `number`
    - `quantityUnit`: `string`
    - `weight`: `number | null`
    - `weightUnit`: `string | null`
    - `value`: `number | null`
    - `cylinder5kg`: `number`
    - `cylinder10kg`: `number`
    - `cylinder14_2kg`: `number`
    - `cylinder19kg`: `number`
  - `freight`: `map`
    - `amount`: `number`
    - `advancePaid`: `number`
    - `balanceDue`: `number`
    - `paymentMode`: `string` (`cash` | `bank_transfer` | `cheque` | `upi` | `credit`)
    - `isCustomFreight525`: `boolean | null`
    - `masterFreight525`: `number | null`
    - `customFreight525Amount`: `number | null`
  - `expenses`: `array<map>`
    - `_id`: `string`
    - `type`: `string`
    - `category`: `string | null`
    - `amount`: `number`
    - `description`: `string`
    - `paidAt`: `Timestamp | null`
    - `date`: `Timestamp | null`
  - `remarks`: `string`
  - `notes`: `string`
  - `createdBy`: `string` (ref → `users`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 2.12 `invoices`
- **Document ID Pattern:** `{invoiceId}` (UUID v4 or legacy ObjectId string)
- **Subcollections:** None
- **Fields:**
  - `id`: `string`
  - `invoiceNumber`: `string` (`IOCL/{vendorCode}{MM}{YY}{seq}` or `JBR/INV/{FY}/{seq}`)
  - `customer`: `string | null` (ref → `customers`)
  - `trip`: `string | null` (ref → `trips`)
  - `trips`: `array<string>` (refs → `trips`)
  - `pickupPlant`: `string`
  - `pickupPlantId`: `string | null` (ref → `plants`)
  - `plant`: `string | null` (legacy alias)
  - `plantCode`: `string`
  - `workOrderNumber`: `string`
  - `workOrderDate`: `string`
  - `invoiceType`: `string` (`tax_invoice` | `proforma` | `credit_note` | `debit_note`)
  - `supplyType`: `string` (`intrastate` | `interstate`)
  - `placeOfSupply`: `string`
  - `reverseCharge`: `boolean`
  - `description`: `string`
  - `lineItems`: `array<map>`
    - `description`: `string`
    - `hsnSacCode`: `string`
    - `quantity`: `number`
    - `unit`: `string`
    - `rate`: `number`
    - `amount`: `number`
    - `gstRate`: `number`
    - `cgst`: `number`
    - `sgst`: `number`
    - `igst`: `number`
    - `totalWithGst`: `number`
  - `subTotal`: `number`
  - `totalCgst`: `number`
  - `totalSgst`: `number`
  - `totalIgst`: `number`
  - `totalGst`: `number`
  - `grandTotal`: `number`
  - `roundOff`: `number`
  - `amountPaid`: `number`
  - `balanceDue`: `number`
  - `status`: `string` (`draft` | `sent` | `partially_paid` | `paid` | `overdue` | `cancelled`)
  - `invoiceDate`: `Timestamp | string`
  - `dueDate`: `Timestamp | string`
  - `billerDetails`: `map`
    - `name`: `string`
    - `gstin`: `string`
    - `address`: `string`
    - `stateCode`: `string`
    - `pan`: `string`
  - `recipientDetails`: `map`
    - `name`: `string`
    - `gstin`: `string`
    - `address`: `string`
    - `state`: `string`
    - `stateCode`: `string`
  - `payments`: `array<map>`
    - `amount`: `number`
    - `paymentDate`: `Timestamp | string`
    - `mode`: `string` (`cash` | `bank_transfer` | `cheque` | `upi` | `credit`)
    - `reference`: `string`
    - `notes`: `string`
  - `notes`: `string`
  - `termsConditions`: `string`
  - `createdBy`: `string` (ref → `users`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

### 2.13 `expenses`
- **Document ID Pattern:** `{YYYY-MM}` (grouped by `expenseDate`)
- **Subcollections:** `chunks`
- **Monthly Parent Fields (`expenses/{YYYY-MM}`):**
  - `month`: `number`
  - `year`: `number`
  - `activeChunkId`: `string`
  - `totalCount`: `number`
  - `totalAmount`: `number`
  - `categoryTotals`: `map<string, number>`
  - `chunkList`: `array<string>`
  - `updatedAt`: `Timestamp`

#### 2.13.1 Subcollection: `expenses/{YYYY-MM}/chunks`
- **Parent Collection:** `expenses/{YYYY-MM}`
- **Document ID Pattern:** `chunk_{NNN}`
- **Chunk Target Size:** ~400 KB (`409,600` bytes serialized)
- **Fields:**
  - `chunkId`: `string`
  - `monthKey`: `string`
  - `recordCount`: `number`
  - `estimatedBytes`: `number`
  - `isFull`: `boolean`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
  - `records`: `map<expenseId, ExpenseRecord>`
    - `id`: `string`
    - `expenseNumber`: `string` (`JBR-EXP-XXXXX`)
    - `category`: `string` (`fuel` | `diesel` | `toll` | `driver_salary` | `driver_allowance` | `driver_incentive` | `driver_advance` | `vehicle_maintenance` | `vehicle_repair` | `tyre` | `insurance_premium` | `rto_tax` | `permit_fees` | `loading_unloading` | `loading_charges` | `unloading_charges` | `office_rent` | `office_supplies` | `salary` | `bank_emi` | `kharchi` | `lump_sum` | `cap_short` | `miscellaneous` | `other`)
    - `amount`: `number`
    - `gstApplicable`: `boolean`
    - `gstRate`: `number`
    - `gstAmount`: `number`
    - `totalAmount`: `number`
    - `expenseDate`: `Timestamp`
    - `paymentMode`: `string` (`cash` | `bank_transfer` | `cheque` | `upi` | `credit_card` | `petty_cash` | `ccms` | `net_banking` | `other`)
    - `linkedTrip`: `string | null` (ref → `trips`)
    - `linkedVehicle`: `string | null` (ref → `vehicles`)
    - `linkedDriver`: `string | null` (ref → `drivers`)
    - `vendor`: `string`
    - `description`: `string`
    - `notes`: `string`
    - `approvalStatus`: `string | null`
    - `odometer`: `number | null`
    - `startOdometer`: `number | null`
    - `endOdometer`: `number | null`
    - `fuelLitres`: `number | null`
    - `kmTravelled`: `number | null`
    - `paidBy`: `string | null` (ref → `users`)
    - `approvedBy`: `string | null` (ref → `users`)
    - `createdBy`: `string` (ref → `users`)
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

---

### 2.14 `ledgerEntries`
- **Document ID Pattern:** `{YYYY-MM}` (grouped by `transactionDate`)
- **Subcollections:** `chunks`
- **Monthly Parent Fields (`ledgerEntries/{YYYY-MM}`):**
  - `month`: `number`
  - `year`: `number`
  - `fiscalYear`: `string`
  - `activeChunkId`: `string`
  - `totalCount`: `number`
  - `totalDebit`: `number`
  - `totalCredit`: `number`
  - `chunkList`: `array<string>`
  - `updatedAt`: `Timestamp`

#### 2.14.1 Subcollection: `ledgerEntries/{YYYY-MM}/chunks`
- **Parent Collection:** `ledgerEntries/{YYYY-MM}`
- **Document ID Pattern:** `chunk_{NNN}`
- **Chunk Target Size:** ~400 KB (`409,600` bytes serialized)
- **Fields:**
  - `chunkId`: `string`
  - `monthKey`: `string`
  - `recordCount`: `number`
  - `estimatedBytes`: `number`
  - `isFull`: `boolean`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
  - `records`: `map<entryId, LedgerEntryRecord>`
    - `id`: `string`
    - `entryNumber`: `string` (`JBR-JNL-XXXXXX`)
    - `entryType`: `string` (`income` | `expense` | `payment_received` | `payment_made` | `journal` | `adjustment`)
    - `debitAccount`: `string`
    - `creditAccount`: `string`
    - `debitAmt`: `number`
    - `creditAmt`: `number`
    - `amount`: `number`
    - `description`: `string`
    - `narration`: `string`
    - `transactionDate`: `Timestamp`
    - `financialMonth`: `number`
    - `fiscalYear`: `string`
    - `paymentMode`: `string` (`cash` | `bank_transfer` | `cheque` | `upi` | `other`)
    - `isCashExpense`: `boolean`
    - `referenceType`: `string | null` (`Invoice` | `Expense` | `Payment`)
    - `referenceId`: `string | null`
    - `referenceNumber`: `string | null`
    - `party`: `string | null` (ref → `customers`)
    - `linkedVehicle`: `string | null` (ref → `vehicles`)
    - `linkedDriver`: `string | null` (ref → `drivers`)
    - `vehicleNumber`: `string | null`
    - `verifiedBy`: `string | null` (ref → `users`)
    - `createdBy`: `string` (ref → `users`)
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

---

### 2.15 `ccLedgerEntries`
- **Document ID Pattern:** `{YYYY-MM}` (grouped by `transactionDate`)
- **Subcollections:** `chunks`
- **Monthly Parent Fields (`ccLedgerEntries/{YYYY-MM}`):**
  - `month`: `number`
  - `year`: `number`
  - `fiscalYear`: `string`
  - `activeChunkId`: `string`
  - `totalCount`: `number`
  - `totalDebit`: `number`
  - `totalCredit`: `number`
  - `chunkList`: `array<string>`
  - `updatedAt`: `Timestamp`

#### 2.15.1 Subcollection: `ccLedgerEntries/{YYYY-MM}/chunks`
- **Parent Collection:** `ccLedgerEntries/{YYYY-MM}`
- **Document ID Pattern:** `chunk_{NNN}`
- **Chunk Target Size:** ~400 KB (`409,600` bytes serialized)
- **Fields:**
  - `chunkId`: `string`
  - `monthKey`: `string`
  - `recordCount`: `number`
  - `estimatedBytes`: `number`
  - `isFull`: `boolean`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
  - `records`: `map<entryId, CCLedgerEntryRecord>`
    - `id`: `string`
    - `entryNumber`: `string` (`JBR-CC-XXXXXX`)
    - `transactionDate`: `Timestamp`
    - `financialMonth`: `number`
    - `fiscalYear`: `string`
    - `description`: `string`
    - `entryType`: `string` (`debit` | `credit`)
    - `debitAmount`: `number`
    - `creditAmount`: `number`
    - `amount`: `number`
    - `paymentMode`: `string`
    - `reference`: `string`
    - `narration`: `string`
    - `createdBy`: `string | null` (ref → `users`)
    - `createdAt`: `Timestamp`
    - `updatedAt`: `Timestamp`

---

### 2.16 `mileageLogs`
- **Document ID Pattern:** `{YYYY-MM}` (grouped by `date`)
- **Subcollections:** `chunks`
- **Monthly Parent Fields (`mileageLogs/{YYYY-MM}`):**
  - `month`: `number`
  - `year`: `number`
  - `activeChunkId`: `string`
  - `totalCount`: `number`
  - `chunkList`: `array<string>`
  - `updatedAt`: `Timestamp`

#### 2.16.1 Subcollection: `mileageLogs/{YYYY-MM}/chunks`
- **Parent Collection:** `mileageLogs/{YYYY-MM}`
- **Document ID Pattern:** `chunk_{NNN}`
- **Chunk Target Size:** ~400 KB (`409,600` bytes serialized)
- **Fields:**
  - `chunkId`: `string`
  - `monthKey`: `string`
  - `recordCount`: `number`
  - `estimatedBytes`: `number`
  - `isFull`: `boolean`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
  - `records`: `map<logId, MileageLogRecord>`
    - `id`: `string`
    - `vehicle`: `string` (ref → `vehicles`)
    - `date`: `string` (`YYYY-MM-DD`)
    - `fuelLitres`: `number`
    - `kmTravelled`: `number`
    - `averageKmPerLitre`: `number`
    - `startOdometer`: `number | null`
    - `endOdometer`: `number | null`
    - `costPerLitre`: `number`
    - `totalCost`: `number`
    - `notes`: `string`
    - `source`: `string | null` (`expense` | `manual`)
    - `sourceId`: `string | null` (ref → `expenses`)
    - `createdBy`: `string` (ref → `users`)
    - `createdAt`: `Timestamp | string`
    - `updatedAt`: `Timestamp | string`

---

### 2.17 `enquiries`
- **Document ID Pattern:** `{enquiryId}` (UUID v4 or Firestore auto-ID)
- **Subcollections:** None
- **Fields:**
  - `id`: `string`
  - `fullName`: `string`
  - `name`: `string | null`
  - `email`: `string`
  - `phone`: `string`
  - `company`: `string`
  - `message`: `string`
  - `status`: `string` (`new` | `contacted` | `completed` | `dismissed`)
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`

---

## 3. Filled Example Data

### 3.1 `users/u_admin_001`
```json
{
  "id": "u_admin_001",
  "name": "Admin User",
  "email": "admin@jbroadlines.com",
  "password": "$2a$12$KIXQ8xQ7Z1bN6eM2sV9rXu8y5v3Q2w1E4r5T6y7U8i9O0p1A2s3D4",
  "role": "admin",
  "phone": "9876543210",
  "avatar": null,
  "isActive": true,
  "lastLogin": "2026-04-20T09:15:00.000Z",
  "resetPasswordToken": null,
  "resetPasswordExpire": null,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-04-20T09:15:00.000Z"
}
```

### 3.2 `vehicles/veh_gj04aw7335` & `vehicles/veh_gj04aw7335/maintenance/maint_001`
```json
{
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
  "assignedDriver": "drv_001",
  "assignedPlant": "plant_sanand",
  "currentLocation": "Sanand Plant",
  "plant": "Sanand Plant",
  "emiAmount": 14500,
  "emiEndDate": "2028-07-10T00:00:00.000Z",
  "loanClosingDate": "2028-07-10T00:00:00.000Z",
  "lastServiceDate": "2026-04-02T00:00:00.000Z",
  "nextServiceDue": "2026-07-02T00:00:00.000Z",
  "notes": "Sanand LPG cylinder carrier",
  "documents": {
    "rc": { "number": "RC-GJ-04-AW-7335", "expiryDate": "2037-12-31T00:00:00.000Z", "fileUrl": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/vehicles/rc/rc_7335.pdf", "url": null },
    "insurance": { "policyNumber": "INS-7335-26", "provider": "HDFC Ergo", "expiryDate": "2026-07-12T00:00:00.000Z", "fileUrl": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/vehicles/insurance/ins_7335.pdf", "url": null },
    "fitness": { "certificateNumber": "FIT-7335", "expiryDate": "2026-07-16T00:00:00.000Z", "fileUrl": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/vehicles/fitness/fit_7335.pdf", "url": null },
    "pollution": { "certificateNumber": "PUC-7335", "expiryDate": "2026-07-15T00:00:00.000Z", "fileUrl": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/vehicles/pollution/puc_7335.pdf", "url": null },
    "permit": { "number": "PRM-7335", "expiryDate": "2026-07-17T00:00:00.000Z", "fileUrl": null, "url": null },
    "nationalPermit": { "number": null, "expiryDate": null, "fileUrl": null },
    "statePermit": { "number": "GJ-PRM-7335", "expiryDate": "2026-07-17T00:00:00.000Z", "fileUrl": null },
    "roadTax": { "number": null, "expiryDate": null, "fileUrl": null, "url": null },
    "lifetimeTax": { "number": "LTT", "expiryDate": null, "fileUrl": null },
    "cll": { "number": "CLL-7335", "expiryDate": "2027-01-16T00:00:00.000Z", "fileUrl": null },
    "loanClosing": { "number": "LN-7335", "amount": 14500, "expiryDate": "2028-07-10T00:00:00.000Z", "fileUrl": null },
    "cylinderInsurance": { "policyNumber": "VLTD-7335", "provider": "Rosmerta", "expiryDate": "2027-01-16T00:00:00.000Z", "fileUrl": null },
    "speedGovernor": { "number": "SG-7335", "fileUrl": null },
    "absCertificate": { "number": "ABS-7335", "fileUrl": null }
  },
  "createdBy": "u_admin_001",
  "createdAt": "2026-01-10T08:00:00.000Z",
  "updatedAt": "2026-04-20T10:30:00.000Z"
}
```
```json
{
  "id": "maint_001",
  "vehicle": "veh_gj04aw7335",
  "maintenanceType": "Engine Oil",
  "serviceDate": "2026-04-02T00:00:00.000Z",
  "nextDueDate": "2026-07-02T00:00:00.000Z",
  "remarks": "15W40 engine oil and filter replacement",
  "attachment": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/maintenance/bill_001.pdf",
  "createdBy": "u_admin_001",
  "createdAt": "2026-04-02T14:20:00.000Z",
  "updatedAt": "2026-04-02T14:20:00.000Z"
}
```

### 3.3 `drivers/drv_001`
```json
{
  "id": "drv_001",
  "employeeId": "JBR-DRV-0001",
  "name": "Ramesh Kumar",
  "phone": "9876500001",
  "alternatePhone": "9876500099",
  "email": "ramesh.driver@jbroadlines.com",
  "dateOfBirth": "1988-05-12T00:00:00.000Z",
  "assignedPlant": "Sanand Plant",
  "licenseNumber": "GJ-0420200012345",
  "licenseType": "Transport",
  "licenseExpiryDate": "2028-06-15T00:00:00.000Z",
  "licenseFileUrl": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/drivers/license/dl_001.pdf",
  "photo": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/drivers/driverPhoto/photo_001.jpg",
  "profileImage": null,
  "employmentType": "permanent",
  "joiningDate": "2023-03-15T00:00:00.000Z",
  "status": "on_trip",
  "isActive": true,
  "currentVehicle": "veh_gj04aw7335",
  "monthlyAdvance": 2000,
  "outstandingBalance": -3500,
  "totalTrips": 142,
  "totalKms": 48920,
  "rating": 4.8,
  "notes": "Hazardous LPG transport certified",
  "address": { "street": "Budhel Highway", "city": "Bhavnagar", "state": "Gujarat", "pincode": "364002" },
  "salary": { "base": 20000, "dailyAllowance": 100, "perDay": 100, "perKm": 100, "perTrip": 0 },
  "bankDetails": { "accountNumber": "12345678901", "ifscCode": "SBIN0001234", "bankName": "SBI", "accountHolderName": "Ramesh Kumar" },
  "documents": {
    "aadhar": { "number": "123456789012", "fileUrl": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/drivers/aadhar/aadhar_001.pdf", "url": null },
    "pan": { "number": "ABCDE1234F", "fileUrl": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/drivers/pan/pan_001.pdf", "url": null },
    "drivingLicense": { "number": "GJ-0420200012345", "fileUrl": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/drivers/license/dl_001.pdf" },
    "license": { "url": null },
    "driverPhoto": { "fileUrl": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/drivers/driverPhoto/photo_001.jpg" },
    "gForm": { "number": "GF-2026-01", "issueDate": "2026-01-01", "expiryDate": "2027-01-01", "fileUrl": null },
    "hzghForm": { "number": "HZ-2026-01", "issueDate": "2026-01-01", "expiryDate": "2027-01-01", "fileUrl": null },
    "policeVerification": { "number": "PV-8821", "issueDate": "2025-11-01", "expiryDate": "2026-11-01", "fileUrl": null },
    "trainingCard": { "number": "TC-9910", "issueDate": "2026-02-01", "expiryDate": "2027-02-01", "fileUrl": null }
  },
  "createdBy": "u_admin_001",
  "createdAt": "2023-03-15T09:00:00.000Z",
  "updatedAt": "2026-04-20T10:30:00.000Z"
}
```

### 3.4 `customers/cust_iocl_001`
```json
{
  "id": "cust_iocl_001",
  "customerId": "JBR-CUST-0001",
  "companyName": "M/S.INDIAN OIL CORPORATION LIMITED",
  "contactPerson": "Rajeev Mehta",
  "phone": "9811100001",
  "alternatePhone": "02717242100",
  "email": "logistics@indianoil.in",
  "gstin": "24AAACI1681G1ZV",
  "pan": "AAACI1681G",
  "billingAddress": { "street": "GIDC Sanand Phase II", "city": "Ahmedabad", "state": "Gujarat", "pincode": "382110", "country": "India" },
  "shippingAddress": { "street": "GIDC Sanand Phase II", "city": "Ahmedabad", "state": "Gujarat", "pincode": "382110", "country": "India" },
  "category": "premium",
  "creditLimit": 2500000,
  "paymentTerms": 30,
  "leadSource": "direct",
  "outstandingBalance": 148500,
  "totalBusiness": 1850000,
  "notes": "Vendor Code: 11036986",
  "isActive": true,
  "createdBy": "u_admin_001",
  "createdAt": "2026-01-05T00:00:00.000Z",
  "updatedAt": "2026-04-20T12:00:00.000Z"
}
```

### 3.5 `plants/plant_sanand` & `plants/plant_sanand/documents/pdoc_001`
```json
{
  "id": "plant_sanand",
  "name": "Sanand Plant",
  "customerName": "M/S.INDIAN OIL CORPORATION LIMITED",
  "plantCode": "3176",
  "address": "IOCL LPG Bottling Plant, GIDC Sanand-II, Ahmedabad, Gujarat - 382110",
  "state": "Gujarat",
  "stateCode": "24",
  "gstNumber": "24AAACI1681G1ZV",
  "workOrderNumber": "WO/SAN/2026/114",
  "workOrderDate": "2026-04-01",
  "loadingPrice": 550,
  "loadingPrice342": 550,
  "loadingPrice525": 800,
  "driverLoadingPrice342": 450,
  "driverLoadingPrice525": 700,
  "isActive": true,
  "createdBy": "u_admin_001",
  "updatedBy": "u_admin_001",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-04-01T10:00:00.000Z"
}
```
```json
{
  "id": "pdoc_001",
  "plantId": "plant_sanand",
  "plantName": "Sanand Plant",
  "startDate": "2026-04-01",
  "endDate": "2027-03-31",
  "fileUrl": "https://storage.googleapis.com/jbroadlines.firebasestorage.app/plants/wo_sanand_2026.pdf",
  "originalName": "Sanand_Work_Order_2026_27.pdf",
  "fileSize": 482190,
  "uploadedBy": "u_admin_001",
  "createdAt": "2026-04-01T10:05:00.000Z",
  "updatedAt": "2026-04-01T10:05:00.000Z"
}
```

### 3.6 `freightMasters/plant_sanand`
```json
{
  "plantId": "plant_sanand",
  "plantName": "Sanand Plant",
  "rateCount": 2,
  "estimatedBytes": 1120,
  "chunked": false,
  "activeChunkId": null,
  "chunkList": [],
  "updatedAt": "2026-04-15T11:00:00.000Z",
  "rates": {
    "fm_akshar_gas": {
      "id": "fm_akshar_gas",
      "destinationName": "AKSHAR GAS",
      "pickupPlant": "plant_sanand",
      "km": 234,
      "freight342": 11142,
      "freight525": 14655,
      "customFreight525": 0,
      "loadingAmount": 550,
      "unloadingAmount": 300,
      "unloadingAmount342": 300,
      "unloadingAmount525": 450,
      "rate14_2kg": 32.58,
      "rate5kg": 47.57,
      "rate10kg": 47.57,
      "rate19kg": 48.87,
      "isActive": true,
      "createdBy": "u_admin_001",
      "updatedBy": "u_admin_001",
      "createdAt": "2026-01-01T00:00:00.000Z",
      "updatedAt": "2026-04-15T11:00:00.000Z"
    },
    "fm_aravali_gas": {
      "id": "fm_aravali_gas",
      "destinationName": "ARAVALI GAS",
      "pickupPlant": "plant_sanand",
      "km": 565,
      "freight342": 24571,
      "freight525": 35190,
      "customFreight525": 0,
      "loadingAmount": 550,
      "unloadingAmount": 350,
      "unloadingAmount342": 350,
      "unloadingAmount525": 500,
      "rate14_2kg": 71.85,
      "rate5kg": 104.90,
      "rate10kg": 104.90,
      "rate19kg": 107.78,
      "isActive": true,
      "createdBy": "u_admin_001",
      "updatedBy": "u_admin_001",
      "createdAt": "2026-01-01T00:00:00.000Z",
      "updatedAt": "2026-01-01T00:00:00.000Z"
    }
  }
}
```

### 3.7 `freightAuditLogs/2026-04` & `chunks/chunk_000`
```json
{
  "month": 4,
  "year": 2026,
  "activeChunkId": "chunk_000",
  "totalCount": 2,
  "chunkList": ["chunk_000"],
  "updatedAt": "2026-04-15T11:05:00.000Z"
}
```
```json
{
  "chunkId": "chunk_000",
  "monthKey": "2026-04",
  "recordCount": 2,
  "estimatedBytes": 740,
  "isFull": false,
  "createdAt": "2026-04-15T11:00:00.000Z",
  "updatedAt": "2026-04-15T11:05:00.000Z",
  "records": {
    "fal_001": {
      "id": "fal_001",
      "freightMaster": "fm_akshar_gas",
      "plantId": "plant_sanand",
      "destinationName": "AKSHAR GAS",
      "changedField": "freight525",
      "previousValue": 14400,
      "newValue": 14655,
      "userName": "Admin User",
      "updatedBy": "u_admin_001",
      "timestamp": "2026-04-15T11:00:00.000Z",
      "createdAt": "2026-04-15T11:00:00.000Z",
      "updatedAt": "2026-04-15T11:00:00.000Z"
    },
    "fal_002": {
      "id": "fal_002",
      "freightMaster": "fm_akshar_gas",
      "plantId": "plant_sanand",
      "destinationName": "AKSHAR GAS",
      "changedField": "unloadingAmount525",
      "previousValue": 400,
      "newValue": 450,
      "userName": "Admin User",
      "updatedBy": "u_admin_001",
      "timestamp": "2026-04-15T11:05:00.000Z",
      "createdAt": "2026-04-15T11:05:00.000Z",
      "updatedAt": "2026-04-15T11:05:00.000Z"
    }
  }
}
```

### 3.8 `driverAttendances/2026-04` & `days/2026-04-20`
```json
{
  "month": 4,
  "year": 2026,
  "totalDriversMarked": 2,
  "updatedAt": "2026-04-20T08:10:00.000Z",
  "summary": {
    "drv_001": { "present": 18, "absent": 1, "half_day": 1, "paid_leave": 0, "totalWorkingDays": 18.5 },
    "drv_002": { "present": 20, "absent": 0, "half_day": 0, "paid_leave": 0, "totalWorkingDays": 20 }
  }
}
```
```json
{
  "date": "2026-04-20T00:00:00.000Z",
  "dateStr": "2026-04-20",
  "markedCount": 2,
  "updatedAt": "2026-04-20T08:10:00.000Z",
  "records": {
    "drv_001": {
      "id": "att_20260420_drv001",
      "driver": "drv_001",
      "date": "2026-04-20T00:00:00.000Z",
      "status": "present",
      "markedBy": "u_admin_001",
      "createdAt": "2026-04-20T08:10:00.000Z",
      "updatedAt": "2026-04-20T08:10:00.000Z"
    },
    "drv_002": {
      "id": "att_20260420_drv002",
      "driver": "drv_002",
      "date": "2026-04-20T00:00:00.000Z",
      "status": "absent",
      "markedBy": "u_admin_001",
      "createdAt": "2026-04-20T08:10:00.000Z",
      "updatedAt": "2026-04-20T08:10:00.000Z"
    }
  }
}
```

### 3.9 `driverSettlements/2026-04`
```json
{
  "month": 4,
  "year": 2026,
  "settledCount": 2,
  "estimatedBytes": 1360,
  "chunked": false,
  "activeChunkId": null,
  "chunkList": [],
  "updatedAt": "2026-04-30T18:00:00.000Z",
  "records": {
    "drv_001": {
      "id": "settle_202604_drv001",
      "driver": "drv_001",
      "month": 4,
      "year": 2026,
      "baseSalary": 18000,
      "dailyAllowanceAmount": 2700,
      "monthlyAdvance": 2000,
      "incentive": 0,
      "loadingCharges": 1800,
      "unloadingCharges": 600,
      "kharchi": 3500,
      "advances": 2000,
      "otherExpenses": 0,
      "totalEarnings": 20700,
      "totalDeductions": 7900,
      "finalSalaryPayable": 12800,
      "presentDays": 27,
      "absentDays": 3,
      "totalMonthDays": 30,
      "status": "saved",
      "remarks": "April 2026 settlement",
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-30T18:00:00.000Z",
      "updatedAt": "2026-04-30T18:00:00.000Z"
    },
    "drv_002": {
      "id": "settle_202604_drv002",
      "driver": "drv_002",
      "month": 4,
      "year": 2026,
      "baseSalary": 20000,
      "dailyAllowanceAmount": 3000,
      "monthlyAdvance": 0,
      "incentive": 0,
      "loadingCharges": 1350,
      "unloadingCharges": 300,
      "kharchi": 2000,
      "advances": 0,
      "otherExpenses": 250,
      "totalEarnings": 23000,
      "totalDeductions": 3900,
      "finalSalaryPayable": 19100,
      "presentDays": 30,
      "absentDays": 0,
      "totalMonthDays": 30,
      "status": "saved",
      "remarks": "Full month present",
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-30T18:05:00.000Z",
      "updatedAt": "2026-04-30T18:05:00.000Z"
    }
  }
}
```

### 3.10 `driverLedgerEntries/2026-04` & `chunks/chunk_000`
```json
{
  "month": 4,
  "year": 2026,
  "activeChunkId": "chunk_000",
  "totalCount": 2,
  "chunkList": ["chunk_000"],
  "driverTotals": {
    "drv_001": { "totalCredits": 20700, "totalDebits": 1500, "byEntryType": { "salary": 18000, "daily_allowance": 2700, "kharchi": 1500 } }
  },
  "updatedAt": "2026-04-30T18:00:00.000Z"
}
```
```json
{
  "chunkId": "chunk_000",
  "monthKey": "2026-04",
  "recordCount": 2,
  "estimatedBytes": 820,
  "isFull": false,
  "createdAt": "2026-04-20T10:30:00.000Z",
  "updatedAt": "2026-04-30T18:00:00.000Z",
  "records": {
    "dle_001": {
      "id": "dle_001",
      "driver": "drv_001",
      "entryType": "kharchi",
      "type": "debit",
      "amount": 1500,
      "description": "Trip kharchi for JBR-TRIP-202604-0001",
      "transactionDate": "2026-04-20T10:30:00.000Z",
      "referenceType": "Trip",
      "referenceId": "trip_202604_001",
      "referenceNumber": "expense-texp_001",
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-20T10:30:00.000Z",
      "updatedAt": "2026-04-20T10:30:00.000Z"
    },
    "dle_002": {
      "id": "dle_002",
      "driver": "drv_001",
      "entryType": "salary",
      "type": "credit",
      "amount": 18000,
      "description": "Monthly Salary Credit for 4/2026",
      "transactionDate": "2026-04-28T00:00:00.000Z",
      "referenceType": "DriverSettlement",
      "referenceId": "settle_202604_drv001",
      "referenceNumber": null,
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-30T18:00:00.000Z",
      "updatedAt": "2026-04-30T18:00:00.000Z"
    }
  }
}
```

### 3.11 `trips/trip_202604_001`
```json
{
  "id": "trip_202604_001",
  "tripNumber": "JBR-TRIP-202604-0001",
  "ervNumber": "ERV-2026-4410",
  "vehicle": "veh_gj04aw7335",
  "driver": "drv_001",
  "customer": "cust_iocl_001",
  "invoice": "inv_202604_001",
  "pickupPlant": "Sanand Plant",
  "pickupPlantId": "plant_sanand",
  "destinationAgency": "AKSHAR GAS",
  "destinationAgencyId": "fm_akshar_gas",
  "origin": { "city": "Sanand Plant", "state": "Gujarat", "address": "Pickup Station" },
  "destination": { "city": "AKSHAR GAS", "state": "Gujarat", "address": "Delivery Depot" },
  "tripType": "FTL",
  "scheduledDeparture": "2026-04-20T09:00:00.000Z",
  "scheduledArrival": "2026-04-20T21:00:00.000Z",
  "actualDeparture": "2026-04-20T10:15:00.000Z",
  "actualArrival": "2026-04-20T18:45:00.000Z",
  "distanceKm": 234,
  "actualKm": 241,
  "status": "completed",
  "cancellationReason": null,
  "loadingAmount": 550,
  "unloadingAmount": 450,
  "loadingPriceType": "525",
  "customLoadingPrice": 0,
  "totalBusinessTilDate": 14655,
  "cargo": {
    "description": "LPG Cylinders",
    "quantity": 525,
    "quantityUnit": "cylinders",
    "weight": 18.5,
    "weightUnit": "tons",
    "value": 950000,
    "cylinder5kg": 0,
    "cylinder10kg": 0,
    "cylinder14_2kg": 0,
    "cylinder19kg": 0
  },
  "freight": {
    "amount": 14655,
    "advancePaid": 1500,
    "balanceDue": 13155,
    "paymentMode": "bank_transfer",
    "isCustomFreight525": false,
    "masterFreight525": 14655,
    "customFreight525Amount": null
  },
  "expenses": [
    { "_id": "texp_001", "type": "kharchi", "category": "kharchi", "amount": 1500, "description": "Trip kharchi", "paidAt": "2026-04-20T10:30:00.000Z", "date": null }
  ],
  "remarks": "Delivered on schedule",
  "notes": "",
  "createdBy": "u_admin_001",
  "createdAt": "2026-04-20T08:45:00.000Z",
  "updatedAt": "2026-04-20T19:00:00.000Z"
}
```

### 3.12 `invoices/inv_202604_001`
```json
{
  "id": "inv_202604_001",
  "invoiceNumber": "IOCL/11036986042601",
  "customer": "cust_iocl_001",
  "trip": "trip_202604_001",
  "trips": ["trip_202604_001"],
  "pickupPlant": "Sanand Plant",
  "pickupPlantId": "plant_sanand",
  "plant": "Sanand Plant",
  "plantCode": "3176",
  "workOrderNumber": "WO/SAN/2026/114",
  "workOrderDate": "2026-04-01",
  "invoiceType": "tax_invoice",
  "supplyType": "intrastate",
  "placeOfSupply": "Gujarat",
  "reverseCharge": true,
  "description": "TRANSPORTATION CHARGES OF LPG CYLINDER FOR THE MONTH OF APRIL 2026",
  "lineItems": [
    {
      "description": "SANAND PLANT REIBRUSMENT AS PER MONTH APR-2026 FORTNIGHT 16-04-2026 TO 30-04-2026 NO- 11036986042601",
      "hsnSacCode": "996791",
      "quantity": 1,
      "unit": "trip",
      "rate": 14655,
      "amount": 14655,
      "gstRate": 0,
      "cgst": 0,
      "sgst": 0,
      "igst": 0,
      "totalWithGst": 14655
    }
  ],
  "subTotal": 14655,
  "totalCgst": 0,
  "totalSgst": 0,
  "totalIgst": 0,
  "totalGst": 0,
  "grandTotal": 14655,
  "roundOff": 0,
  "amountPaid": 14655,
  "balanceDue": 0,
  "status": "paid",
  "invoiceDate": "2026-04-30T00:00:00.000Z",
  "dueDate": "2026-05-30T00:00:00.000Z",
  "billerDetails": { "name": "J. B. Roadlines", "gstin": "24AAKFJ1232B1Z1", "address": "Budhel, Bhavnagar", "stateCode": "24", "pan": "AAKFJ1232B" },
  "recipientDetails": { "name": "M/S.INDIAN OIL CORPORATION LIMITED", "gstin": "24AAACI1681G1ZV", "address": "GIDC Sanand Phase II, Ahmedabad, Gujarat - 382110", "state": "Gujarat", "stateCode": "24" },
  "payments": [
    { "amount": 14655, "paymentDate": "2026-05-10T00:00:00.000Z", "mode": "bank_transfer", "reference": "UTR99881122", "notes": "NEFT settled" }
  ],
  "notes": "GST payable under RCM",
  "termsConditions": "Payment due within 30 days.",
  "createdBy": "u_admin_001",
  "createdAt": "2026-04-30T17:00:00.000Z",
  "updatedAt": "2026-05-10T12:00:00.000Z"
}
```

### 3.13 `expenses/2026-04` & `chunks/chunk_000`
```json
{
  "month": 4,
  "year": 2026,
  "activeChunkId": "chunk_000",
  "totalCount": 2,
  "totalAmount": 8065.60,
  "categoryTotals": { "diesel": 6865.60, "toll": 1200 },
  "chunkList": ["chunk_000"],
  "updatedAt": "2026-04-20T14:00:00.000Z"
}
```
```json
{
  "chunkId": "chunk_000",
  "monthKey": "2026-04",
  "recordCount": 2,
  "estimatedBytes": 1140,
  "isFull": false,
  "createdAt": "2026-04-20T11:30:00.000Z",
  "updatedAt": "2026-04-20T14:00:00.000Z",
  "records": {
    "exp_202604_001": {
      "id": "exp_202604_001",
      "expenseNumber": "JBR-EXP-00001",
      "category": "diesel",
      "amount": 6865.60,
      "gstApplicable": false,
      "gstRate": 0,
      "gstAmount": 0,
      "totalAmount": 6865.60,
      "expenseDate": "2026-04-20T11:30:00.000Z",
      "paymentMode": "ccms",
      "linkedTrip": "trip_202604_001",
      "linkedVehicle": "veh_gj04aw7335",
      "linkedDriver": "drv_001",
      "vendor": "HPCL Highway Pump",
      "description": "Diesel fill 70L",
      "notes": "Auto-logged to mileage",
      "approvalStatus": "approved",
      "odometer": 145550,
      "startOdometer": 145270,
      "endOdometer": 145550,
      "fuelLitres": 70,
      "kmTravelled": 280,
      "paidBy": "u_admin_001",
      "approvedBy": "u_admin_001",
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-20T11:30:00.000Z",
      "updatedAt": "2026-04-20T11:30:00.000Z"
    },
    "exp_202604_002": {
      "id": "exp_202604_002",
      "expenseNumber": "JBR-EXP-00002",
      "category": "toll",
      "amount": 1200,
      "gstApplicable": false,
      "gstRate": 0,
      "gstAmount": 0,
      "totalAmount": 1200,
      "expenseDate": "2026-04-20T14:00:00.000Z",
      "paymentMode": "bank_transfer",
      "linkedTrip": "trip_202604_001",
      "linkedVehicle": "veh_gj04aw7335",
      "linkedDriver": "drv_001",
      "vendor": "NHAI FASTag",
      "description": "Bavla toll plaza",
      "notes": "",
      "approvalStatus": "approved",
      "odometer": null,
      "startOdometer": null,
      "endOdometer": null,
      "fuelLitres": null,
      "kmTravelled": null,
      "paidBy": "u_admin_001",
      "approvedBy": "u_admin_001",
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-20T14:00:00.000Z",
      "updatedAt": "2026-04-20T14:00:00.000Z"
    }
  }
}
```

### 3.14 `ledgerEntries/2026-04` & `chunks/chunk_000`
```json
{
  "month": 4,
  "year": 2026,
  "fiscalYear": "2026-27",
  "activeChunkId": "chunk_000",
  "totalCount": 2,
  "totalDebit": 1200,
  "totalCredit": 14655,
  "chunkList": ["chunk_000"],
  "updatedAt": "2026-04-20T15:00:00.000Z"
}
```
```json
{
  "chunkId": "chunk_000",
  "monthKey": "2026-04",
  "recordCount": 2,
  "estimatedBytes": 1080,
  "isFull": false,
  "createdAt": "2026-04-20T14:00:00.000Z",
  "updatedAt": "2026-04-20T15:00:00.000Z",
  "records": {
    "led_202604_001": {
      "id": "led_202604_001",
      "entryNumber": "JBR-JNL-000001",
      "entryType": "expense",
      "debitAccount": "Toll",
      "creditAccount": "Bank",
      "debitAmt": 1200,
      "creditAmt": 0,
      "amount": 1200,
      "description": "Bavla toll plaza",
      "narration": "",
      "transactionDate": "2026-04-20T14:00:00.000Z",
      "financialMonth": 4,
      "fiscalYear": "2026-27",
      "paymentMode": "bank_transfer",
      "isCashExpense": false,
      "referenceType": "Expense",
      "referenceId": "exp_202604_002",
      "referenceNumber": "JBR-EXP-00002",
      "party": null,
      "linkedVehicle": "veh_gj04aw7335",
      "linkedDriver": "drv_001",
      "vehicleNumber": "GJ-04-AW-7335",
      "verifiedBy": null,
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-20T14:00:00.000Z",
      "updatedAt": "2026-04-20T14:00:00.000Z"
    },
    "led_202604_002": {
      "id": "led_202604_002",
      "entryNumber": "JBR-JNL-000002",
      "entryType": "payment_received",
      "debitAccount": "Bank",
      "creditAccount": "Accounts Receivable",
      "debitAmt": 0,
      "creditAmt": 14655,
      "amount": 14655,
      "description": "Payment received for invoice IOCL/11036986042601 (Ref: UTR99881122)",
      "narration": "IOCL April settlement",
      "transactionDate": "2026-04-20T15:00:00.000Z",
      "financialMonth": 4,
      "fiscalYear": "2026-27",
      "paymentMode": "bank_transfer",
      "isCashExpense": false,
      "referenceType": "Invoice",
      "referenceId": "inv_202604_001",
      "referenceNumber": "IOCL/11036986042601",
      "party": "cust_iocl_001",
      "linkedVehicle": null,
      "linkedDriver": null,
      "vehicleNumber": null,
      "verifiedBy": "u_admin_001",
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-20T15:00:00.000Z",
      "updatedAt": "2026-04-20T15:00:00.000Z"
    }
  }
}
```

### 3.15 `ccLedgerEntries/2026-04` & `chunks/chunk_000`
```json
{
  "month": 4,
  "year": 2026,
  "fiscalYear": "2026-27",
  "activeChunkId": "chunk_000",
  "totalCount": 2,
  "totalDebit": 50000,
  "totalCredit": 150000,
  "chunkList": ["chunk_000"],
  "updatedAt": "2026-04-20T16:00:00.000Z"
}
```
```json
{
  "chunkId": "chunk_000",
  "monthKey": "2026-04",
  "recordCount": 2,
  "estimatedBytes": 860,
  "isFull": false,
  "createdAt": "2026-04-20T15:00:00.000Z",
  "updatedAt": "2026-04-20T16:00:00.000Z",
  "records": {
    "cc_202604_001": {
      "id": "cc_202604_001",
      "entryNumber": "JBR-CC-000001",
      "transactionDate": "2026-04-20T15:00:00.000Z",
      "financialMonth": 4,
      "fiscalYear": "2026-27",
      "description": "HDFC CC Transfer to Driver Pool",
      "entryType": "debit",
      "debitAmount": 50000,
      "creditAmount": 0,
      "amount": 50000,
      "paymentMode": "bank_transfer",
      "reference": "NEFT-445512",
      "narration": "Monthly operational float",
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-20T15:00:00.000Z",
      "updatedAt": "2026-04-20T15:00:00.000Z"
    },
    "cc_202604_002": {
      "id": "cc_202604_002",
      "entryNumber": "JBR-CC-000002",
      "transactionDate": "2026-04-20T16:00:00.000Z",
      "financialMonth": 4,
      "fiscalYear": "2026-27",
      "description": "IOCL Bill Credit Deposit",
      "entryType": "credit",
      "debitAmount": 0,
      "creditAmount": 150000,
      "amount": 150000,
      "paymentMode": "bank_transfer",
      "reference": "UTR-881122",
      "narration": "Client remittance",
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-20T16:00:00.000Z",
      "updatedAt": "2026-04-20T16:00:00.000Z"
    }
  }
}
```

### 3.16 `mileageLogs/2026-04` & `chunks/chunk_000`
```json
{
  "month": 4,
  "year": 2026,
  "activeChunkId": "chunk_000",
  "totalCount": 2,
  "chunkList": ["chunk_000"],
  "updatedAt": "2026-04-21T09:00:00.000Z"
}
```
```json
{
  "chunkId": "chunk_000",
  "monthKey": "2026-04",
  "recordCount": 2,
  "estimatedBytes": 840,
  "isFull": false,
  "createdAt": "2026-04-20T11:30:00.000Z",
  "updatedAt": "2026-04-21T09:00:00.000Z",
  "records": {
    "mil_202604_001": {
      "id": "mil_202604_001",
      "vehicle": "veh_gj04aw7335",
      "date": "2026-04-20",
      "fuelLitres": 70,
      "kmTravelled": 280,
      "averageKmPerLitre": 4.0,
      "startOdometer": 145270,
      "endOdometer": 145550,
      "costPerLitre": 98.08,
      "totalCost": 6865.60,
      "notes": "Auto-logged from expense JBR-EXP-00001",
      "source": "expense",
      "sourceId": "exp_202604_001",
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-20T11:30:00.000Z",
      "updatedAt": "2026-04-20T11:30:00.000Z"
    },
    "mil_202604_002": {
      "id": "mil_202604_002",
      "vehicle": "veh_gj04aw7335",
      "date": "2026-04-21",
      "fuelLitres": 60,
      "kmTravelled": 246,
      "averageKmPerLitre": 4.1,
      "startOdometer": 145550,
      "endOdometer": 145796,
      "costPerLitre": 98.08,
      "totalCost": 5884.80,
      "notes": "Return trip fill",
      "source": "manual",
      "sourceId": null,
      "createdBy": "u_admin_001",
      "createdAt": "2026-04-21T09:00:00.000Z",
      "updatedAt": "2026-04-21T09:00:00.000Z"
    }
  }
}
```

### 3.17 `enquiries/enq_001`
```json
{
  "id": "enq_001",
  "fullName": "Vikram Desai",
  "name": "Vikram Desai",
  "email": "vikram@gujaratgascorp.com",
  "phone": "9825011223",
  "company": "Gujarat Industrial Gas",
  "message": "Need 3 LPG cylinder carrier trucks on monthly contract from Hazira.",
  "status": "new",
  "createdAt": "2026-04-20T16:40:00.000Z",
  "updatedAt": "2026-04-20T16:40:00.000Z"
}
```

---

## 4. Lookup Indexes and Counters

### 4.1 Lookup Indexes

| Collection | Document ID | Fields | Example Document |
|---|---|---|---|
| `freightRateIndex` | `{rateId}` | `plantId: string`, `chunkId: string \| null` | `{ "plantId": "plant_sanand", "chunkId": null }` |
| `expenseIndex` | `{expenseId}` | `monthKey: string`, `chunkId: string` | `{ "monthKey": "2026-04", "chunkId": "chunk_000" }` |
| `ledgerIndex` | `{entryId}` | `monthKey: string`, `chunkId: string`, `referenceType: string \| null`, `referenceId: string \| null` | `{ "monthKey": "2026-04", "chunkId": "chunk_000", "referenceType": "Expense", "referenceId": "exp_202604_002" }` |
| `ccLedgerIndex` | `{entryId}` | `monthKey: string`, `chunkId: string` | `{ "monthKey": "2026-04", "chunkId": "chunk_000" }` |
| `driverLedgerIndex` | `{entryId}` | `monthKey: string`, `chunkId: string`, `driverId: string`, `referenceType: string \| null`, `referenceId: string \| null`, `referenceNumber: string \| null` | `{ "monthKey": "2026-04", "chunkId": "chunk_000", "driverId": "drv_001", "referenceType": "Trip", "referenceId": "trip_202604_001", "referenceNumber": "expense-texp_001" }` |
| `mileageIndex` | `{logId}` | `monthKey: string`, `chunkId: string`, `vehicleId: string`, `source: string \| null`, `sourceId: string \| null` | `{ "monthKey": "2026-04", "chunkId": "chunk_000", "vehicleId": "veh_gj04aw7335", "source": "expense", "sourceId": "exp_202604_001" }` |

### 4.2 Atomic Counters (`counters`)

| Document ID | Fields | Example Document |
|---|---|---|
| `counters/drivers` | `seq: number` | `{ "seq": 23 }` |
| `counters/customers` | `seq: number` | `{ "seq": 10 }` |
| `counters/trips` | `byMonth: map<YYYYMM, number>` | `{ "byMonth": { "202604": 124 } }` |
| `counters/invoices` | `byFy: map<FY, number>`, `byIoclCustomer: map<customerId, number>` | `{ "byFy": { "26-27": 48 }, "byIoclCustomer": { "cust_iocl_001": 12 } }` |
| `counters/expenses` | `seq: number` | `{ "seq": 1842 }` |
| `counters/ledgerEntries` | `seq: number` | `{ "seq": 942 }` |
| `counters/ccLedgerEntries` | `seq: number` | `{ "seq": 135 }` |
