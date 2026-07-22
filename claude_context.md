# Claude Project Context — Retail ERP v3.0

## Quick Reference

| Item | Value |
|------|-------|
| **Project** | Retail ERP for Home Appliance & Electronics |
| **Platform** | Google Apps Script + Google Sheets |
| **Currency** | BDT (৳) |
| **Version** | 3.0 |
| **Sheets** | 34 total |
| **User Roles** | Super Admin, Admin, Manager, Cashier |
| **Device Priority** | Tablet-first (10-13" landscape) |

---

## Document Numbering Formats

| Document | Format | Example |
|----------|--------|---------|
| Sales Invoice | `INV-#####` | INV-10025 |
| Sales Return | `SR-####` | SR-0015 |
| Purchase Invoice | `PUR-####` | PUR-0050 |
| Purchase Return | `PR-####` | PR-0010 |
| Installment Sale | `INS-#####` | INS-10025 |
| Installment Collection | `INC-#####` | INC-0050 |

---

## Complete Sheet List (34 Sheets)

### Core Data
| # | Sheet Name | Purpose |
|---|-----------|---------|
| 1 | Settings | Shop info, invoice config, installment defaults, system settings |
| 2 | Roles | Role definitions |
| 3 | Permissions | Role-module-action permission matrix |
| 4 | Users | User accounts with hashed passwords + salt |

### Customer Domain
| # | Sheet Name | Purpose |
|---|-----------|---------|
| 5 | Customers | Master customer records (Phone = unique key) |
| 6 | Customer_Ledger | Unified transaction ledger per customer |
| 7 | Customer_Payments | Regular payment records against dues |
| 8 | Customer_Advance_Payments | Advance payment records with remaining balance |

### Supplier Domain
| # | Sheet Name | Purpose |
|---|-----------|---------|
| 9 | Suppliers | Master supplier records (Phone = unique key) |
| 10 | Supplier_Ledger | Unified transaction ledger per supplier |
| 11 | Supplier_Payments | Payment records (dues + advances) |
| 12 | Supplier_Credits | Supplier credit records |

### Product Domain
| # | Sheet Name | Purpose |
|---|-----------|---------|
| 13 | Categories | Product categories (home appliance focused) |
| 14 | Units | Measurement units |
| 15 | Products | Master product records |
| 16 | Stock_Movements | Per-product stock in/out history |
| 17 | Stock_Adjustments | Manual stock adjustment records |

### Cash Domain
| # | Sheet Name | Purpose |
|---|-----------|---------|
| 18 | Cash_Sessions | Daily cash session records |
| 19 | Cash_Transactions | All cash in/out transactions |

### Sales Domain
| # | Sheet Name | Purpose |
|---|-----------|---------|
| 20 | Invoices | Sales invoice master records |
| 21 | Invoice_Items | Line items per invoice |
| 22 | Sales_Returns | Sales return master records |
| 23 | Sales_Return_Items | Line items per sales return |

### Installment Domain (NEW in v3.0)
| # | Sheet Name | Purpose |
|---|-----------|---------|
| 24 | Installment_Sales | Master record per installment transaction |
| 25 | Installment_Schedules | Monthly schedule lines (due date, amount, status) |
| 26 | Installment_Collections | Individual payment collection records |

### Purchase Domain
| # | Sheet Name | Purpose |
|---|-----------|---------|
| 27 | Purchases | Purchase invoice master records |
| 28 | Purchase_Items | Line items per purchase |
| 29 | Purchase_Returns | Purchase return master records (NEW in v3.0) |
| 30 | Purchase_Return_Items | Line items per purchase return (NEW in v3.0) |

### Expense Domain
| # | Sheet Name | Purpose |
|---|-----------|---------|
| 31 | Expenses | Expense records |
| 32 | Expense_Categories | Expense category definitions |

### Audit & Backup
| # | Sheet Name | Purpose |
|---|-----------|---------|
| 33 | Audit_Log | Complete audit trail of all actions |
| 34 | Backups | Backup history log |

---

## Product Categories (Home Appliance)

1. TV
2. Refrigerator
3. Air Conditioner
4. Washing Machine
5. Microwave Oven
6. Blender/Mixer
7. Electric Kettle
8. Rice Cooker
9. Water Heater (Geyser)
10. Iron
11. Fan
12. LED Light
13. Voltage Stabilizer
14. Other

---

## Service Layer Modules

One service per business domain:

- `ProductService`
- `CustomerService`
- `SupplierService`
- `CashSessionService`
- `SalesService`
- `SalesReturnService`
- `PurchaseService`
- `PurchaseReturnService`
- `ExpenseService`
- `InstallmentService`
- `AdvancePaymentService`
- `DashboardService`
- `ReportService`
- `SettingsService`
- `AuthService`

---

## UI Layer Modules (Client-Side)

One file per module:

- `POS.js` — Point of Sale + Cash Change Calculator + Installment Sale trigger
- `SalesManagement.js` — Invoice list, view, cancel, duplicate
- `SalesReturn.js` — Return processing (with/without invoice)
- `Installment.js` — Installment schedule view, collection
- `Products.js` — Product CRUD, stock adjustment, stock history
- `Customers.js` — Customer CRUD, ledger, payments, installments, advances
- `Suppliers.js` — Supplier CRUD, ledger, payments, transactions, advances
- `Purchases.js` — Purchase CRUD, history, supplier advance offset
- `PurchaseReturns.js` — Purchase return processing
- `Expenses.js` — Expense CRUD, category management
- `Reports.js` — All report generation and export
- `Settings.js` — Shop config, invoice settings, installment settings, users, roles, backup/restore
- `Core.js` — Shared: state, API wrapper, toast/modal, shell/navigation

---

## Key Derived Fields (Script-Maintained Only)

| Field | Sheet | Updated By |
|-------|-------|-----------|
| `CurrentStock` | Products | ProductService / SalesService / PurchaseService / StockAdjustment |
| `CurrentDue` | Customers | CustomerService / SalesService / SalesReturnService / PaymentService |
| `AdvanceBalance` | Customers | AdvancePaymentService |
| `CurrentDue` | Suppliers | SupplierService / PurchaseService / PurchaseReturnService / PaymentService |
| `AdvanceBalance` | Suppliers | SupplierPaymentService |
| `CashIn` / `CashOut` / `ExpectedCash` | Cash_Sessions | CashSessionService |
| `TotalCollected` / `RemainingAmount` | Installment_Sales | InstallmentService / SalesReturnService |

---

## Permission Matrix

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

> V=View, C=Create, E=Edit, D=Delete/Deactivate, A=Admin-only

---

## Critical Implementation Rules

1. **Date Safety:** Never send `Date` objects through `google.script.run`. Convert to strings immediately.
2. **Batch Operations:** Every read = single `getValues()`. Every write = single `setValues()` or `appendRow()`. No per-cell loops.
3. **Locking:** One script-wide lock per compound write. Released in `finally`. No nested locks.
4. **Response Envelope:** Every server function returns `{success, data, error}`.
5. **Phone Normalization:** Strip whitespace and dashes before comparison/lookup.
6. **Cash Session Gate:** Validate open session before any cash-affecting operation.
7. **Walk-in Resolution:** Always resolve walk-in to real Customer row before sale.
8. **No Live Formulas:** All derived fields updated by Services at write time.
9. **No Permanent Deletes:** Active/Inactive status only.
10. **Immutable Originals:** Returns/cancellations create linked records, never edit originals.

---

## Installment Reminder Badges

| Status | Color | Condition |
|--------|-------|-----------|
| Overdue | Red | Due date < today |
| Due Soon | Yellow | Due date within 3 days |
| Upcoming | Green | Due date > 3 days |

---

## Advance Payment Overpayment Logic

### Customer
```
If PaymentAmount > CurrentDue:
  Prompt: "Payment (৳X) > current due (৳Y). Save as advance?"
  Yes: ৳Y → due clearance, remainder → advance balance
  No: entire amount → advance balance
```

### Supplier (mirrored)
```
If PaymentAmount > CurrentDue:
  Prompt: "Payment (৳X) > current due (৳Y). Save as advance?"
  Yes: ৳Y → due clearance, remainder → advance balance
  No: entire amount → advance balance
```

---

## Installment Calculation (Flat, No Interest)

```
TotalProductPrice = Σ(editable product prices)
Remaining = TotalProductPrice - DownPayment
MonthlyInstallment = round(Remaining / Months)
Remainder = Remaining - (MonthlyInstallment * Months)
FirstMonthAmount = MonthlyInstallment + Remainder
SubsequentMonths = MonthlyInstallment
```

---

## Project Documentation Files

### Read Before Implementing
- `CONTEXT_FOR_NEXT_CHAT.md` — Current task context
- `MODULE_INDEX.md` — Module dependency map
- `FUNCTION_REFERENCE.md` — Existing function signatures

### Read Only for DB/API Changes
- `DATABASE_DOCUMENTATION.md` — Schema details
- `API_REFERENCE.md` — API endpoint definitions

### Update After Changes
- `CHANGELOG.md` — Version history
- `CURRENT_STATE.md` — Current implementation state
- `TASK_BREAKDOWN.md` — Task tracking
