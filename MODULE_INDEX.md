# MODULE_INDEX.md — Retail ERP v3.0

> Read before implementing. This is the dependency map: every module's service layer, client UI layer, and the sheets it reads/writes.

**Platform:** Google Apps Script + Google Sheets
**Last Updated:** 2026-07-22

---

## 1. Foundation Layers (Cross-Cutting, No Business Logic)

| Layer | File(s) | Responsibility | Sheets Touched |
|-------|---------|-----------------|-----------------|
| Utilities | DateUtils.gs, ResponseEnvelope.gs, Validators.gs, LockUtils.gs, SheetIO.gs | Date-safe serialization, {success,data,error} envelope, shared validators, single script-wide lock helper, batch read/write helpers | None — pure functions |
| Database | Database.gs, SchemaDefinitions.gs | Generic batched CRUD, schema-driven access, atomic sequence counters | Generic access — touches all 34 sheets mechanically, zero business rules |
| Auth | AuthService.gs (server) + login screen in Core.js (client) | Login, session token issuance/validation, role→module→action checks | Users, Roles, Permissions, Audit_Log |
| Core (shared client) | Core.js | Client state, google.script.run API wrapper, toast/modal system, shell/navigation, envelope validation | None directly — consumed by every UI module |

---

## 2. Business Modules (per SRS §4)

### Module 1 — Dashboard
- Service: DashboardService.gs
- UI: Dashboard.js
- Sheets (read-only): Invoices, Installment_Sales, Installment_Schedules, Purchases, Cash_Sessions, Customers, Suppliers, Products, Expenses
- Writes: none — pure aggregation

### Module 2 — POS / Sales (incl. 2A Installment Sale Popup)
- Services: SalesService.gs, CashSessionService.gs, CustomerService.gs (walk-in resolve), ProductService.gs (stock), InstallmentService.gs (2A popup)
- UI: POS.js
- Sheets: Invoices, Invoice_Items, Products, Stock_Movements, Customers, Customer_Ledger, Cash_Sessions, Cash_Transactions, Installment_Sales, Installment_Schedules, Audit_Log
- Notes: Cash Change Calculator is client-DOM only — never touches a sheet

### Module 3 — Sales Management
- Service: SalesService.gs
- UI: SalesManagement.js
- Sheets: Invoices, Invoice_Items, Customer_Ledger, Products/Stock_Movements (restore on cancel), Cash_Sessions/Cash_Transactions (reverse), Installment_Schedules (cancel + reversal), Audit_Log

### Module 4 — Sales Return
- Service: SalesReturnService.gs
- UI: SalesReturn.js
- Sheets: Sales_Returns, Sales_Return_Items, Invoices (ReturnedAmount/NetSale/ReturnStatus), Products/Stock_Movements, Customer_Ledger, Cash_Sessions/Cash_Transactions, Installment_Sales/Installment_Schedules (proportional reversal), Audit_Log

### Module 5 — Customer Module (incl. Advance Payments + Receive Installment)
- Services: CustomerService.gs, AdvancePaymentService.gs, InstallmentService.gs (receive installment)
- UI: Customers.js
- Sheets: Customers, Customer_Ledger, Customer_Payments, Customer_Advance_Payments, Installment_Sales, Installment_Schedules, Installment_Collections, Cash_Sessions/Cash_Transactions, Audit_Log

### Module 6 — Supplier Module (redesigned to match Customer layout)
- Services: SupplierService.gs, AdvancePaymentService.gs (mirrored)
- UI: Suppliers.js
- Sheets: Suppliers, Supplier_Ledger, Supplier_Payments, Supplier_Credits, Cash_Sessions/Cash_Transactions, Audit_Log

### Module 7 — Product Module
- Service: ProductService.gs
- UI: Products.js
- Sheets: Categories, Units, Products, Stock_Movements, Stock_Adjustments, Audit_Log

### Module 8 — Purchase Module (incl. Purchase Return)
- Services: PurchaseService.gs, PurchaseReturnService.gs
- UI: Purchases.js, PurchaseReturns.js
- Sheets: Purchases, Purchase_Items, Purchase_Returns, Purchase_Return_Items, Suppliers, Supplier_Ledger, Products/Stock_Movements, Cash_Sessions/Cash_Transactions, Audit_Log

### Module 9 — Expense Module
- Service: ExpenseService.gs
- UI: Expenses.js
- Sheets: Expenses, Expense_Categories, Cash_Sessions/Cash_Transactions, Audit_Log

### Module 10 — Settings
- Services: SettingsService.gs (shop/invoice/installment/system config, sheet bootstrap), AuthService.gs (user/role mgmt)
- UI: Settings.js
- Sheets: Settings, Roles, Permissions, Users, Categories, Units (mgmt entry points), Backups, Audit_Log

### Module 11 — Reports
- Service: ReportService.gs
- UI: Reports.js
- Sheets: read-only across nearly all sheets — Invoices, Invoice_Items, Products, Installment_Sales, Customer_Advance_Payments, Customers, Suppliers, Supplier_Payments, Expenses, Purchases, Purchase_Returns

---

## 3. Sheet → Owning Service Cross-Reference (all 34 sheets)

| # | Sheet | Primary Owning Service | Also Written By |
|---|-------|------------------------|------------------|
| 1 | Settings | SettingsService | — |
| 2 | Roles | AuthService / SettingsService | — |
| 3 | Permissions | AuthService / SettingsService | — |
| 4 | Users | AuthService | SettingsService |
| 5 | Customers | CustomerService | SalesService, SalesReturnService, AdvancePaymentService |
| 6 | Customer_Ledger | CustomerService | SalesService, SalesReturnService, InstallmentService, AdvancePaymentService |
| 7 | Customer_Payments | CustomerService | — |
| 8 | Customer_Advance_Payments | AdvancePaymentService | — |
| 9 | Suppliers | SupplierService | PurchaseService, PurchaseReturnService, AdvancePaymentService |
| 10 | Supplier_Ledger | SupplierService | PurchaseService, PurchaseReturnService, AdvancePaymentService |
| 11 | Supplier_Payments | SupplierService / AdvancePaymentService | — |
| 12 | Supplier_Credits | SupplierService | PurchaseReturnService |
| 13 | Categories | ProductService | — |
| 14 | Units | ProductService | — |
| 15 | Products | ProductService | SalesService, PurchaseService, SalesReturnService, PurchaseReturnService |
| 16 | Stock_Movements | ProductService | SalesService, PurchaseService, SalesReturnService, PurchaseReturnService |
| 17 | Stock_Adjustments | ProductService | — |
| 18 | Cash_Sessions | CashSessionService | SalesService, PurchaseService, ExpenseService, SalesReturnService, PurchaseReturnService, InstallmentService |
| 19 | Cash_Transactions | CashSessionService | (same as above) |
| 20 | Invoices | SalesService | SalesReturnService |
| 21 | Invoice_Items | SalesService | — |
| 22 | Sales_Returns | SalesReturnService | — |
| 23 | Sales_Return_Items | SalesReturnService | — |
| 24 | Installment_Sales | InstallmentService | SalesService, SalesReturnService |
| 25 | Installment_Schedules | InstallmentService | SalesService, SalesReturnService |
| 26 | Installment_Collections | InstallmentService | — |
| 27 | Purchases | PurchaseService | PurchaseReturnService |
| 28 | Purchase_Items | PurchaseService | — |
| 29 | Purchase_Returns | PurchaseReturnService | — |
| 30 | Purchase_Return_Items | PurchaseReturnService | — |
| 31 | Expenses | ExpenseService | — |
| 32 | Expense_Categories | ExpenseService | — |
| 33 | Audit_Log | All services (write-only, via shared utility) | — |
| 34 | Backups | SettingsService | — |

---

## 4. Notes

- AdvancePaymentService and InstallmentService are not separate UI modules — their screens live inside Customers.js/Suppliers.js (advance) and POS.js/Installment.js/Customers.js (installment).
- Core.js is a dependency of every client module and is not tied to any sheet.
- No module bypasses its owning service to write to a sheet directly.
