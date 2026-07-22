# CURRENT_STATE.md — Retail ERP v3.0

**Overall Status:** IN PROGRESS — Phase D (Settings Service + Sheet Setup) underway
**Last Updated:** 2026-07-22

Legend: `NOT STARTED` | `IN PROGRESS` | `COMPLETE` | `BLOCKED`

---

## Phase A — Utilities Layer
| Component | Status | Notes |
|---|---|---|
| DateUtils.gs (date↔string helpers) | COMPLETE | Recursive serializer + explicit date/datetime formatters |
| ResponseEnvelope.gs ({success,data,error}) | COMPLETE | ok()/fail()/wrap() builders |
| Validators.gs | COMPLETE | required fields, positive number, phone format, string length |
| LockUtils.gs (script-wide lock helper) | COMPLETE | withLock() — acquire/finally-release, re-entrancy guard |
| PhoneUtils.gs (normalizer) | COMPLETE | strips whitespace/dashes, used by Validators + services |
| SheetIO.gs (batch read/write helpers) | COMPLETE | batchRead/batchAppend/batchUpdate wrappers |

## Phase B — Database Layer
| Component | Status | Notes |
|---|---|---|
| SchemaDefinitions.gs (34 sheet schemas) | COMPLETE | Column lists, types, PKs, FK refs, status fields, derived-field flags for all 34 sheets |
| Database.gs (generic batched CRUD) | COMPLETE | Batched getRows/insertRow/insertRows/updateRow/findBy with date serialization, type coercion, derived-field stripping |
| Atomic sequence counters (PropertiesService) | COMPLETE | getNextSequence() in Database.gs using LockUtils.withLock() for atomic increment |

## Phase C — Auth Service
| Component | Status | Notes |
|---|---|---|
| AuthService.gs (login, session, permission check) | COMPLETE | Full implementation with password hashing, session management, RBAC |
| Password hashing (salt + hash) | COMPLETE | SHA-256 with 1000 iterations + per-user salt |
| Login UI (in Core.js) | NOT STARTED | |

## Phase D — Settings Service + Sheet Setup
| Component | Status | Notes |
|---|---|---|
| SetupService.gs (sheet bootstrap) | COMPLETE | Creates all 34 sheets with headers, formatting, and data validation |
| SettingsService.gs | COMPLETE | Full implementation with save/retrieve/validate/export/import/reset operations |
| Sheet bootstrap script (create all 34 sheets + headers) | COMPLETE | Implemented in SetupService.gs |
| Settings.js (UI) | NOT STARTED | |

## Phase E — Product Domain
| Component | Status | Notes |
|---|---|---|
| ProductService.gs | COMPLETE | Full CRUD operations for products, categories, and units |
| Products.js (UI) | NOT STARTED | |

## Phase F — Customer Domain
| Component | Status | Notes |
|---|---|---|
| CustomerService.gs | NOT STARTED | |
| AdvancePaymentService.gs (customer side) | NOT STARTED | |
| Customers.js (UI) | NOT STARTED | |

## Phase G — Supplier Domain
| Component | Status | Notes |
|---|---|---|
| SupplierService.gs | NOT STARTED | |
| AdvancePaymentService.gs (supplier side) | NOT STARTED | |
| Suppliers.js (UI) | NOT STARTED | |

## Phase H — Cash Session + POS
| Component | Status | Notes |
|---|---|---|
| CashSessionService.gs | NOT STARTED | |
| SalesService.gs (Complete Sale) | NOT STARTED | |
| POS.js (UI) | NOT STARTED | |
| Installment Sale popup (2A) | NOT STARTED | |

## Phase I — Sales Management
| Component | Status | Notes |
|---|---|---|
| SalesService.gs (list/view/cancel/duplicate) | NOT STARTED | |
| SalesManagement.js (UI) | NOT STARTED | |

## Phase J — Installment Domain
| Component | Status | Notes |
|---|---|---|
| InstallmentService.gs | NOT STARTED | |
| Installment.js (UI) | NOT STARTED | |

## Phase K — Sales Return
| Component | Status | Notes |
|---|---|---|
| SalesReturnService.gs | NOT STARTED | |
| SalesReturn.js (UI) | NOT STARTED | |

## Phase L — Purchase Domain
| Component | Status | Notes |
|---|---|---|
| PurchaseService.gs | NOT STARTED | |
| Purchases.js (UI) | NOT STARTED | |

## Phase M — Purchase Return
| Component | Status | Notes |
|---|---|---|
| PurchaseReturnService.gs | NOT STARTED | |
| PurchaseReturns.js (UI) | NOT STARTED | |

## Phase N — Expense Domain
| Component | Status | Notes |
|---|---|---|
| ExpenseService.gs | NOT STARTED | |
| Expenses.js (UI) | NOT STARTED | |

## Phase O — Dashboard
| Component | Status | Notes |
|---|---|---|
| DashboardService.gs | NOT STARTED | |
| Dashboard.js (UI) | NOT STARTED | |

## Phase P — Reports
| Component | Status | Notes |
|---|---|---|
| ReportService.gs | NOT STARTED | |
| Reports.js (UI) | NOT STARTED | |

## Phase Q — Demo Data Loader
| Component | Status | Notes |
|---|---|---|
| Demo data generator | NOT STARTED | |

## Phase R — Backup / Restore
| Component | Status | Notes |
|---|---|---|
| Backup | NOT STARTED | |
| Restore | NOT STARTED | |

---

## Sheet Creation Status (34 sheets)

| Sheet Group | Status |
|---|---|
| Settings, Roles, Permissions, Users | NOT CREATED |
| Customers, Customer_Ledger, Customer_Payments, Customer_Advance_Payments | NOT CREATED |
| Suppliers, Supplier_Ledger, Supplier_Payments, Supplier_Credits | NOT CREATED |
| Categories, Units, Products, Stock_Movements, Stock_Adjustments | NOT CREATED |
| Cash_Sessions, Cash_Transactions | NOT CREATED |
| Invoices, Invoice_Items, Sales_Returns, Sales_Return_Items | NOT CREATED |
| Installment_Sales, Installment_Schedules, Installment_Collections | NOT CREATED |
| Purchases, Purchase_Items, Purchase_Returns, Purchase_Return_Items | NOT CREATED |
| Expenses, Expense_Categories | NOT CREATED |
| Audit_Log, Backups | NOT CREATED |

---

## Client-Side Core
| Component | Status |
|---|---|
| Core.js (state, API wrapper, toast/modal, nav shell) | NOT STARTED |

---

## PropertiesService Keys Reserved So Far

| Key | Owner | Purpose |
|---|---|---|
| `LOCK_TIMEOUT_MS` | LockUtils.gs | Bounded wait (ms) before "system busy" failure |
