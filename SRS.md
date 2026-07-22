# Retail ERP — Software Requirements Specification

**Platform:** Google Apps Script + Google Sheets  
**Business Type:** Home Appliance & Electronics Retail (TV, Refrigerator, AC, Washing Machine, and more)  
**Currency:** BDT (৳)  
**Version:** 3.0

> v2.1 consolidated the original SRS and technical refinements. v3.0 adds: (1) Installment Sales with flat monthly calculation (no interest), (2) Cash Change Calculator in POS (non-persistent), (3) Advanced Customer Payments with future sale offset, (4) Redesigned Supplier Module matching Customer Module layout with Supplier Payments and Purchase Returns, (5) Home appliance product categories replacing sanitary products.

**Status:** Requirements only — no implementation has been built against this version.

---

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Architecture](#2-architecture)
3. [Database Design](#3-database-design)
4. [Modules](#4-modules)
5. [Shared Business Rules](#5-shared-business-rules)
6. [UI/UX Requirements](#6-uiux-requirements)
7. [Performance Requirements](#7-performance-requirements)
8. [Reliability Requirements](#8-reliability-requirements)
9. [Concurrency & Data Integrity](#9-concurrency--data-integrity)
10. [Security & Permissions](#10-security--permissions)
11. [Installment Reminder System](#11-installment-reminder-system)
12. [Demo Data Requirements](#12-demo-data-requirements)
13. [Non-Functional Requirements](#13-non-functional-requirements)
14. [Document Numbering](#14-document-numbering)
15. [Project Organization](#15-project-organization)
16. [Appendix A: Complete Sheet List](#appendix-a-complete-sheet-list)

---

## 1. System Overview

### 1.1 Purpose

A fast, modern retail ERP built entirely on Google Apps Script and Google Sheets, for non-technical users in a home appliance and electronics retail business. Supports standard cash sales, installment sales (flat monthly division, no interest), advance customer payments, and full supplier transaction management.

### 1.2 Core Principles

1. **No permanent deletions** — everything uses Active/Inactive status.
2. **Original records are never edited** — all changes create linked records (returns, cancellations, adjustments).
3. **Phone number is the unique identifier** for customers and suppliers.
4. **Walk-in customers are not a separate concept** from regular customers. Every walk-in sale finds-or-creates a real row in Customers, keyed by phone number. `Invoices.CustomerID` is therefore never null.
5. **A cash session must be open** before any sale or cash operation.
6. **Complete audit trail** for every action.
7. **Mobile-first, tablet-primary** responsive design (see §6).
8. **All derived/running-balance fields** (stock, dues, cash totals, installment balances, advance balances) are script-maintained — computed and written once at transaction time, never recalculated via a live Sheet formula (see §9).

### 1.3 User Roles

| Role | Description |
|------|-------------|
| Super Admin | Full system access, user/role management, backup/restore |
| Admin | Full access except backup restore |
| Manager | View, create, edit. Cannot delete/cancel without approval |
| Cashier | POS sales, basic returns, view invoices, receive payments, receive installments |

---

## 2. Architecture

### 2.1 Technology Stack

- **Backend:** Google Apps Script (JavaScript)
- **Database:** Google Sheets
- **Frontend:** HTML5, CSS3, Vanilla JavaScript — The frontend is developed using a modular JavaScript architecture to improve maintainability, scalability, code reusability, and development efficiency.
- **Deployment:** Google Apps Script Web App

### 2.2 Mandatory Code Organization

The codebase must be modular, with a clear separation of concerns:

| Layer | Responsibility |
|-------|---------------|
| **Database** | Generic sheet access only: batch `getValues`/`setValues`, schema-driven CRUD, atomic sequence counters. No business logic. |
| **Services** | One service per business domain (Product, Customer, Supplier, CashSession, Sales, SalesReturn, Purchase, PurchaseReturn, Expense, Installment, AdvancePayment, Dashboard, Report, Settings, Auth). All business rules, validation, and transaction composition live here. |
| **UI (client)** | One file per module on the client side too (POS, Sales Management, Sales Return, Installment, Products, Customers, Suppliers, Purchases, Purchase Returns, Expenses, Reports, Settings), plus a shared Core file (state, API wrapper, toast/modal system, shell/navigation). A single monolithic client script is disallowed. |
| **Utilities** | Cross-cutting helpers used by every layer: date-safe serialization, structured response envelopes, validators, locking helper. |

Every server-side function reachable from the client is a thin wrapper: check permission → call a Service → return through a single shared serialization/error-handling helper (see §8). No exceptions to this pattern.

### 2.3 Server/Client Boundary

The client never calls Sheets APIs, business services, or PropertiesService/LockService directly — it only calls the exposed `api_*` functions via `google.script.run`. This is the sole integration point and the sole place permission checks are enforced server-side.

---

## 3. Database Design

### 3.1 Schema Summary

34 sheets (see Appendix A for the full list). Compared to v2.1, this version adds:

| Addition | Reason |
|----------|--------|
| `Installment_Sales` | Master record for each installment transaction |
| `Installment_Schedules` | Line items: month number, due date, amount, paid status, collection date |
| `Installment_Collections` | Record of each installment payment received |
| `Customer_Advance_Payments` | Tracks advance payments from customers with remaining balance |
| `Supplier_Payments` | Tracks supplier payments (dues and advances) |
| `Purchase_Returns` | Master record for purchase returns |
| `Purchase_Return_Items` | Line items for purchase returns |

### 3.2 Key Derived Fields — All Script-Maintained

The following fields are **never** live Sheet formulas. Each is updated exactly once, at write time, by the Service function that owns the triggering transaction, inside the same lock as every other part of that transaction (§9):

- `Products.CurrentStock`
- `Customers.CurrentDue`
- `Customers.AdvanceBalance`
- `Suppliers.CurrentDue`
- `Suppliers.AdvanceBalance`
- `Cash_Sessions.CashIn` / `CashOut` / `ExpectedCash`
- `Installment_Sales.TotalCollected`
- `Installment_Sales.RemainingAmount`

### 3.3 Walk-in Customer Identity (resolved)

See §1.2. `CustomerService.resolveWalkIn(name, phone, address)` finds-or-creates a Customers row by normalized phone number before the sale is recorded. Contact details are refreshed on repeat visits; `OpeningBalance` / `CurrentDue` / `AdvanceBalance` are left untouched for existing customers.

---

## 4. Modules

### Module 1: Dashboard

- **Top bar:** current date/time, logged-in user.
- **8 summary cards** (responsive grid: 4×2 desktop / 2×4 tablet / 1×8 mobile):
  - Today's Sales
  - Today's Installment Collections
  - Today's Purchase
  - Cash in Drawer
  - Customer Due
  - Supplier Due
  - Low Stock Products
  - Pending Installments
  - *Each clickable, navigating to its module.*
- **Recent Sales** (latest 5)
- **Pending Installments** (latest 5 due today)
- **Low Stock Alert** (latest 5)
- **Quick Actions:** New Sale, New Installment Sale, New Purchase, Add Product, Add Customer
- No charts/graphs. Must render its shell instantly and fill in data asynchronously (§7).

### Module 2: POS / Sales

- **Cash session gate:** sales are disabled until a session is opened (Opening Cash, Opened By, Note). Session status shown as a badge in the header (green = open, red = closed). Closing shows Opening Cash, Cash In, Cash Out, Expected Cash and ends the session.
- **Product search & grid:** search by name (instant) and category (dropdown). Cards show name, price, stock; stock badge green/yellow/red; out-of-stock cards are disabled.
- **Invoice search:** by invoice number or customer phone, with Find/Print actions.
- **Cart:** customer selection defaults to "Walk-in Customer"; walk-in mode requires Name and Phone (mandatory, blocks sale completion) with optional Address. Editable quantity/price per line, auto line totals, discount, auto grand total. Payment: Cash Paid, auto Due. Supports full cash, partial, and full-due payment.
- **Cash Change Calculator (NEW):** Below the payment section, display a "Customer Gives Cash" input field and a "Return Amount" read-only field. As the cashier types in the "Customer Gives Cash" field, instantly calculate and display the change: `Return Amount = max(0, Customer Gives Cash - Grand Total)`. If the entered amount is less than the grand total, display 0 as the return amount. This is for cashier convenience only — neither the entered cash amount nor the calculated return amount is saved to the database, invoice, or any sales record.
- **Installment Sale Button (NEW):** A prominent button in the cart menu labeled "Installment Sale" opens an installment popup screen.
- **Complete Sale** must, as a single transaction:
  1. Validate walk-in fields
  2. Validate non-empty cart
  3. Validate an open cash session
  4. Save invoice + items
  5. Decrement stock with a stock movement record
  6. Update customer due + ledger if due > 0
  7. Update cash session + cash transaction if paid > 0
  8. Print/offer-print the invoice
  9. Clear the cart; keep the session open

### Module 2A: Installment Sale Popup (NEW)

Triggered from the POS cart via the "Installment Sale" button. This is a modal/popup with the following:

| Field | Description |
|-------|-------------|
| Product Selection | Same search grid as POS — select one or more products |
| Product Price | Editable field per product (default = selling price, cashier can override) |
| Down Payment (optional) | Cash paid upfront; defaults to 0 |
| Installment Months | Dropdown: 12 months or 24 months |
| Installment Start Date | Date picker, defaults to today |
| Customer | Same as POS — select existing or create walk-in (Name, Phone mandatory) |

**Auto-Calculation (no interest):**
- `Total Product Price = Σ(editable product prices)`
- `Remaining After Down Payment = Total Product Price - Down Payment`
- `Monthly Installment = Remaining After Down Payment ÷ Installment Months` (rounded to nearest whole BDT, with remainder added to the first month)

- **Auto-generate schedule:** `Installment_Schedules` rows with DueDate (monthly from start date), Amount, Status = "Pending"
- **Print Installment Voucher:** A printable voucher showing: shop info, customer info, product list with prices, total price, down payment, monthly installment amount, full schedule with due dates, and terms. Voucher number format: `INS-#####`.
- **Complete Installment Sale** must, as a single transaction:
  1. Validate all fields
  2. Validate open cash session
  3. Create `Installment_Sales` master record
  4. Create all `Installment_Schedules` lines
  5. Decrement stock with stock movement record
  6. Record down payment in cash session if > 0
  7. Create customer ledger entry if down payment > 0
  8. Print voucher, clear cart

### Module 3: Sales Management

- **Search:** by invoice number / customer name / customer phone; filters by date range, payment status, return status, sale type (Cash / Installment).
- **Live stats:** total invoices, total sales, total due, total installment sales.
- **List columns:** Invoice #, Date, Customer, Phone, Grand Total, Paid, Due, Returned, Sale Type, Invoice Status, Actions.
- **Per-invoice actions:** View, Print, Receive Payment (if Due > 0 and Active), Sales Return (if Active and not fully returned), Save as JPG*, Duplicate Sale, Edit Invoice (permission), Cancel Invoice (permission, mandatory reason).
- **View Invoice popup:** shop info, invoice info, customer info, items table, summary (incl. Net Sale), returns history, timeline.
- **For Installment Sales:** View shows a "View Schedule" button that opens the installment schedule popup showing all months, due dates, amounts, and paid status.
- **Cancel Invoice** must, as a single transaction:
  1. Restore stock for all items
  2. Reverse customer due and create a reversing ledger entry
  3. Reverse any cash payment received
  4. If installment: mark all pending schedules as Cancelled and create reversal entries
  5. Mark the invoice Cancelled with `CancelledBy` / `CancelReason` — never deleted.
- **Duplicate Sale** loads the invoice into POS as a new, editable cart; on completion it is a wholly new invoice number, original untouched.

### Module 4: Sales Return

- **POS-style layout:** search invoice (by number or phone) or Return Without Invoice.
- **Return cart** shows Sold Qty, Previously Returned, Available to Return (always server-recomputed as `SoldQty − Σ previously returned`, never trusted from client state), editable Return Qty (≤ available) and Return Price (permission-gated).
- **Refund Method:** Cash Refund or Adjust to Customer Balance (Store Credit).
- **Installment Sale Returns:** If returning an installment sale product, the system must:
  - (a) reverse the proportional amount from the installment schedule (reduce remaining total, recalculate or reduce future installments)
  - (b) if cash refund selected, record cash-out from session
  - (c) update `Installment_Sales.TotalCollected` and `RemainingAmount`
- **Return Without Invoice:** product search + quantity + price + customer (by phone lookup) + reason; not linked to any invoice.
- **Every return updates:** product stock (increase), invoice `ReturnedAmount` / `NetSale` / `ReturnStatus` (if linked), customer ledger (if store credit), cash session (if cash refund), audit log.
- **Return history:** searchable by return #, invoice #, customer, phone, date.

### Module 5: Customer Module

- **List:** search by name/phone (instant); Add Customer (Name*, Phone* unique, Address, Opening Balance ≥ 0, Notes).
- **View:** Three tabs —
  - **(a) Profile:** current due (large display), advance balance (large display), basic info
  - **(b) Ledger:** full unified ledger (Date, Type, Reference, Debit, Credit, running Balance) showing sales, installment sales, installment collections, advance payments, regular payments, returns
  - **(c) Installments:** active installment schedules with progress bar and quick "Receive Installment" action
  - **(d) Advance Payments:** history of advance payments with remaining balance
- **Receive Payment:** Two modes —
  - **(a) Regular Payment:** against current due (same as v2.1)
  - **(b) Advance Payment (NEW):** customer pays money in advance before any sale. This creates a `Customer_Advance_Payments` record and credits the `Customers.AdvanceBalance`. The cashier can see a message: "Payment (৳1,000) is more than the current due (৳800). Save as advance payment?" If yes, ৳800 goes to due clearance, ৳200 goes to advance balance. If no, the entire amount is saved as advance. Advance balance is displayed prominently and can be used to offset future sales.
- **Receive Installment (NEW):** From the Installments tab or from a reminder notification. Select an active installment sale, select the month(s) to pay, enter amount (default = scheduled amount), payment method. Updates: `Installment_Schedules` status to Paid, `Installment_Collections` record, `Installment_Sales.TotalCollected`, customer ledger, cash session if cash payment.
- **Edit:** same fields as add, phone must remain unique.
- `CurrentDue` and `AdvanceBalance` are never manually editable — always derived (§3.2).
- **Deactivate** (status only, no delete) — inactive customers can't be selected in POS but remain visible in history/reports.

### Module 6: Supplier Module (REDESIGNED)

Complete redesign to match Customer Module in layout, navigation, and functionality for a consistent user experience.

- **List:** search by name/phone (instant); Add Supplier (Name*, Phone* unique, Address, Opening Balance ≥ 0, Notes).
- **View:** Three tabs —
  - **(a) Profile:** current due (large display), advance balance (large display), basic info
  - **(b) Ledger:** full unified ledger (Date, Type, Reference, Debit, Credit, running Balance) showing purchases, purchase returns, payments, advance payments
  - **(c) Transactions:** all supplier transactions in one place (purchases, payments, advances, returns) with current balance
  - **(d) Advance Payments:** history of advance payments with remaining balance
- **Supplier Payment (NEW):** Two modes —
  - **(a) Pay Dues:** against current supplier due
  - **(b) Advance Payment:** pay supplier in advance for future purchases. Creates `Supplier_Payments` record. If paying more than current due: "Payment (৳50,000) is more than the current due (৳40,000). Save as advance payment?" If yes, ৳40,000 clears due, ৳10,000 goes to advance. If no, entire amount saved as advance. Updates `Suppliers.CurrentDue` and `Suppliers.AdvanceBalance`, supplier ledger, cash session.
- **Edit:** same fields as add, phone must remain unique.
- `CurrentDue` and `AdvanceBalance` are never manually editable — always derived.
- **Deactivate** (status only, no delete).

### Module 7: Product Module

- **Categories updated for home appliances:** TV, Refrigerator, Air Conditioner, Washing Machine, Microwave Oven, Blender/Mixer, Electric Kettle, Rice Cooker, Water Heater (Geyser), Iron, Fan, LED Light, Voltage Stabilizer, Other.
- **List:** search by name, category filter; Add Product (Name*, Category*, Unit*, Supplier* with quick-add, Purchase Price ≥ 0, Selling Price ≥ Purchase Price [admin override allowed], Opening Stock ≥ 0, Min Stock ≥ 0).
- **Edit:** all fields except `CurrentStock` (read-only, derived).
- **Stock Adjustment popup:** signed quantity (+add / −remove), mandatory Reason (Damage/Stock Count Correction/Lost/Expired/Returned/Other), optional note; must not allow stock to go negative.
- **Category/Unit management:** add/edit/deactivate; a category in use by products cannot be deleted (deactivate only).
- **Low Stock badge** (`CurrentStock ≤ MinStock`) and **Out of Stock badge** (`CurrentStock = 0`, blocks sale in POS).
- **Per-product Stock Movement History:** Date, Reference, Type, Qty In/Out, Balance, User.

### Module 8: Purchase Module

- **Three tabs:** New Purchase, Purchase History, Suppliers.
- **New Purchase:** supplier select (+quick add), auto purchase number, line items (product, qty > 0, unit price ≥ 0, discount), summary (subtotal/discount/grand total/paid/due), payment method.
- **Supplier Advance Offset:** If supplier has an advance balance, show it during purchase and allow using it to reduce the purchase due amount.
- **Complete Purchase**, as a single transaction:
  1. Create purchase + items
  2. Increase stock per item
  3. Update supplier due + ledger (if due > 0)
  4. Update cash session (if paid in cash)
  5. Audit log
- **Purchase Return (NEW — full module):**
  - Search purchase by number or supplier phone, or return without purchase.
  - Return cart shows Purchased Qty, Previously Returned, Available to Return (server-recomputed), editable Return Qty (≤ available) and Return Price.
  - Refund Method: Cash Refund, Reduce Supplier Due, Supplier Credit.
  - Every purchase return updates: product stock (decrease), purchase record `ReturnStatus`, supplier ledger, cash session (if cash refund), audit log.
  - Purchase return history: searchable by return #, purchase #, supplier, phone, date.
  - Purchase cancellation supports `CancelledBy` / `CancelReason` audit fields.

### Module 9: Expense Module

The Expense Module allows users to record and manage daily business expenses such as salary, shop rent, electricity bills, transport, personal withdrawals, office supplies, and other operational costs. Each expense includes the date, category, description, amount, payment source (Cash, Bank, or Mobile Banking), and optional notes or attachments. Users can add, view, edit, and delete expense records based on their permissions. The module automatically updates the selected payment account balance and provides expense reports by date, category, and payment method to support accurate financial tracking and decision-making.

- **List:** search by category/note/date/payment method; Add/Edit Expense (Date, Category* with quick-add, Amount > 0, Payment Method*, Reference #, Note).
- If Payment Method = Cash: automatically records a cash-out transaction against the open session (fails cleanly if no session is open).
- **Delete** is Admin-only, confirmation required, recorded in audit log.

### Module 10: Settings

Super Admin/Admin only. Sections: Shop Information, Invoice Settings (with live preview), Installment Settings (default month options: 12/24, voucher template), User Management, Roles & Permissions, Categories & Units, Backup & Restore, System Settings.

- Only Super Admin may manage users, manage roles, or restore a backup.
- All setting changes are audit-logged and apply immediately, no restart.
- **Backup** = a timestamped full copy of the spreadsheet (Drive file copy), logged to the `Backups` sheet.
- **Restore** is Super-Admin-only, requires explicit confirmation, warns that it replaces all module data.

### Module 11: Reports

| Report | Filters | Output |
|--------|---------|--------|
| Sales Summary | Date range | Per-day invoices, grand total, net sale, returned, installment sales; grand totals |
| Product-wise Sales | Date range, category | Qty sold, revenue per product |
| Installment Collection Report | Date range, customer | Per-installment sale: total, collected, remaining, overdue count |
| Advance Payment Report | Customer, date range | Advance received, used, remaining balance |
| Customer Due Report | — | Customers with Due > 0, sorted by due |
| Supplier Due Report | — | Suppliers with Due > 0, sorted by due |
| Supplier Transaction Report | Supplier, date range | Purchases, returns, payments, advances, running balance |
| Stock Valuation | — | Per-product stock × purchase price, total inventory value |
| Expense Report | Date range | Total by category |
| Profit & Loss (basic) | Date range | Net Sale − COGS − Expenses |

Each report exports to Excel/PDF.

---

## 5. Shared Business Rules

1. **Phone number = unique identifier** for customers and suppliers (normalized: whitespace/dashes stripped before comparison).
2. **Original invoices/purchases are never edited** by returns or cancellations — all changes create linked records.
3. **No permanent deletions** — Active/Inactive status throughout.
4. **All transactions auto-update ledgers** (customer, supplier, stock, cash, installment, advance) as part of one atomic operation (§9).
5. **A cash session must be active** before any sale or cash-affecting operation.
6. **Walk-in customers always resolve to a real Customers row** (§3.3).
7. **Partial returns are normal and unlimited** until the sold quantity is fully returned.
8. **Return without invoice** is supported via product search + customer phone lookup.
9. **Permission-based actions** (edit, cancel, price override) are enforced server-side on every call, not just hidden client-side.
10. **Complete audit trail:** every action logs user, timestamp, module, record ID, before/after values.
11. **Installment sales use flat division** — no interest calculation. `Monthly = (Total - DownPayment) / Months`. Remainder from rounding is added to the first month's amount.
12. **Cash Change Calculator values are never persisted.** They exist only in the client DOM for cashier convenience.
13. **Advance payments are tracked separately from dues.** They can offset future sales but are not automatically applied to current dues unless explicitly chosen by the user.

### Document Numbering

| Document | Format | Example |
|----------|--------|---------|
| Sales Invoice | `INV-#####` | INV-10025 |
| Sales Return | `SR-####` | SR-0015 |
| Purchase Invoice | `PUR-####` | PUR-0050 |
| Purchase Return | `PR-####` | PR-0010 |
| Installment Sale | `INS-#####` | INS-10025 |
| Installment Collection | `INC-#####` | INC-0050 |

---

## 6. UI/UX Requirements

### 6.1 Priority Order

1. Tablet-first — primary target is 10–13" tablets in landscape mode.
2. Fully mobile-friendly — usable on small phones without horizontal scrolling of the page shell.
3. Desktop-correct — must also work well on wide desktop screens.
4. All interactive elements must be touch-friendly (minimum ~44px hit targets).

### 6.2 Navigation Pattern

- **Desktop (≥1024px):** persistent left sidebar, full module labels.
- **Tablet/mobile (<1024px):** sidebar replaced by a bottom navigation bar; content area reflows to single/double-column grids.

### 6.3 Visual Language

- **Font:** Inter
- **Color palette:**
  - Primary: `#4F46E5`
  - Success: `#10B981`
  - Warning: `#F59E0B`
  - Danger: `#EF4444`
  - Info: `#3B82F6`
- **10px corner radius** on cards/buttons/inputs
- **Pill-shaped status badges**
- **Top-right toast notifications** auto-dismissing after 4s
- **Centered modals** (600/900/1100px width tiers)

---

## 7. Performance Requirements

- **Load UI first, fetch data asynchronously.** The application shell must render synchronously and instantly; all data-dependent content is fetched afterward.
- **Minimize Google Sheets API calls.** Every read is a single batched `getValues()`; every write is a single batched `setValues()` or `appendRow()`. No per-cell loops.
- **Cache slow-changing reference data** (Settings, Products, Categories, Units) with a short-TTL server-side cache, invalidated on write.

---

## 8. Reliability Requirements

### 8.1 Critical Date Rule (mandatory, no exceptions)

- A raw JavaScript `Date` object must never be sent through `google.script.run` in either direction.
- Every date read from a Sheet is converted to a plain string immediately.
- Every server response passes through one shared serialization helper that recursively converts any Date to a string.
- A dedicated, reusable date-formatting helper is used everywhere.

### 8.2 Error Handling

- Every server function returns a structured `{success, data, error}` envelope — never a bare value, never a thrown exception reaching the client.
- The client validates this envelope before touching data on every call, centrally (one wrapper function).
- Client-side calls carry their own try/catch/promise-rejection handling and surface failures via toast.

### 8.3 General

The system must be maintainable and easy to extend: new modules or reports should be addable without touching unrelated files.

---

## 9. Concurrency & Data Integrity

- **Locking:** every compound write operation acquires a single script-wide lock for its full duration and releases it in a `finally` block. Nested lock acquisition is a bug.
- **Atomic numbering:** invoice/return/purchase/installment numbers are generated from a script-property-backed counter, read and incremented under the same lock.
- **Transactional integrity:** steps ordered so the riskiest step happens first; if a later step throws, a `FailedTransaction`-style audit entry records what succeeded.
- **Retry policy:** if a lock cannot be acquired within a bounded wait, fail with "system busy, please retry".

---

## 10. Security & Permissions

- **Username + password authentication.** Session token held in client memory only, validated server-side on every call.
- **Every permission-gated server function re-checks** role → module → action before executing.
- **Passwords hashed with per-user random salt.**

### Permission Matrix

| Module | Super Admin | Admin | Manager | Cashier |
|--------|-------------|-------|---------|---------|
| Dashboard | V,C,E,D,A | V,C,E,D | V,C,E | V |
| POS | V,C,E,D,A | V,C,E,D | V,C,E | V,C |
| Sales Management | V,C,E,D,A | V,C,E,D | V,C,E | V |
| Sales Return | V,C,E,D,A | V,C,E,D | V,C,E | V,C |
| Installment | V,C,E,D,A | V,C,E,D | V,C,E | V,C |
| Products | V,C,E,D,A | V,C,E,D | V,C,E | V |
| Customers | V,C,E,D,A | V,C,E,D | V,C,E | V,C* |
| Suppliers | V,C,E,D,A | V,C,E,D | V,C,E | V |
| Purchases | V,C,E,D,A | V,C,E,D | V,C,E | V |
| Purchase Returns | V,C,E,D,A | V,C,E,D | V,C,E | V |
| Expenses | V,C,E,D,A | V,C,E,D | V,C,E | V,C |
| Reports | V,C,E,D,A | V,C,E,D | V,C,E | V |
| Settings | V,C,E,D,A | V,C,E | V | — |

*Cashier can receive installment payments and advance payments from customers.

> Legend: V=View, C=Create, E=Edit, D=Delete/Deactivate, A=Admin-only (backup/restore/roles)

---

## 11. Installment Reminder System (NEW)

The system must track upcoming installment due dates.

- **Dashboard:** "Pending Installments" card shows count and total amount due today.
- **Customer Module > Installments tab:** Each pending installment row shows a "Due in X days" badge (red if overdue, yellow if within 3 days, green if > 3 days).
- **Reminder trigger:** A daily check (or manual refresh) identifies installments due within the next 3 days or overdue. These are surfaced in the Dashboard and can be filtered in the Installment Collection Report.
- **No automated SMS/email** (future improvement), but the UI must make overdue installments highly visible.

---

## 12. Demo Data Requirements

Realistic demo data must be loadable on demand (idempotent):

- Categories, Units appropriate to a home appliance retailer.
- 20+ Products across categories (TV, Fridge, AC, etc.), realistic BDT pricing, varied stock levels including at least one below minimum.
- 4+ Suppliers, 6+ Customers (mix of opening balances, including zero).
- Several days of trading history: cash sessions, sales invoices (mixed paid/partial/due), at least 2 installment sales (one 12-month, one 24-month), at least one purchase, at least one expense per day, at least one sales return, at least one installment collection, at least one advance customer payment, at least one supplier payment.
- The most recent day is left with a live, open cash session and at least one same-day sale.
- Demo data must be generated by exercising the real service-layer functions.

---

## 13. Non-Functional Requirements / Known Scale Limits

- Google Sheets has practical ceilings. An archival strategy should be planned for `Audit_Log` / `Stock_Movements` / `Cash_Transactions` / `Installment_Schedules` / `Installment_Collections`.
- Apps Script execution has a 6-minute ceiling — batch operations are mandatory.
- "Save as JPG" is an optional enhancement.

---

## 14. Document Numbering

| Document | Format | Example |
|----------|--------|---------|
| Sales Invoice | `INV-#####` | INV-10025 |
| Sales Return | `SR-####` | SR-0015 |
| Purchase Invoice | `PUR-####` | PUR-0050 |
| Purchase Return | `PR-####` | PR-0010 |
| Installment Sale | `INS-#####` | INS-10025 |
| Installment Collection | `INC-#####` | INC-0050 |

---

## 15. Project Organization

Before starting any new development task, review `CONTEXT_FOR_NEXT_CHAT.md`, `MODULE_INDEX.md`, and `FUNCTION_REFERENCE.md` to understand the relevant module and existing implementation.

Refer to `DATABASE_DOCUMENTATION.md` and `API_REFERENCE.md` only if the task involves database or API changes.

After completing the task, if the implementation changes project behavior, update `CHANGELOG.md`, `CURRENT_STATE.md`, and `TASK_BREAKDOWN.md` to keep the project documentation accurate and synchronized.

---

## Appendix A: Complete Sheet List (34)

1. Settings
2. Roles
3. Permissions
4. Users
5. Customers
6. Customer_Ledger
7. Customer_Payments
8. Customer_Advance_Payments
9. Suppliers
10. Supplier_Ledger
11. Supplier_Payments
12. Supplier_Credits
13. Categories
14. Units
15. Products
16. Stock_Movements
17. Stock_Adjustments
18. Cash_Sessions
19. Cash_Transactions
20. Invoices
21. Invoice_Items
22. Sales_Returns
23. Sales_Return_Items
24. Installment_Sales
25. Installment_Schedules
26. Installment_Collections
27. Purchases
28. Purchase_Items
29. Purchase_Returns
30. Purchase_Return_Items
31. Expenses
32. Expense_Categories
33. Audit_Log
34. Backups
