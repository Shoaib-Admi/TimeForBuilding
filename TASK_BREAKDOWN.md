# TASK_BREAKDOWN.md — Retail ERP v3.0

**Rule:** Build ONE numbered task at a time. Do not generate code for multiple tasks in a single response. Update this file's status column and CURRENT_STATE.md after each completed task.

**Last Updated:** 2026-07-22

---

## Phase 1 — Utilities Layer
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 1.1 | Date-safe serialization | DateUtils.gs — recursive Date→string serializer, dedicated formatters | — | COMPLETE |
| 1.2 | Response envelope helper | ResponseEnvelope.gs — ok()/fail()/wrap() builders | — | COMPLETE |
| 1.3 | Phone normalizer | PhoneUtils.gs — strip whitespace/dashes | — | COMPLETE |
| 1.4 | Locking helper | LockUtils.gs — withLock(), bounded wait, finally-release, no nesting | — | COMPLETE |
| 1.5 | Input validators | Validators.gs — required fields, positive numbers, phone format | 1.3 | COMPLETE |
| 1.6 | Batch Sheets I/O helpers | SheetIO.gs — batchRead/batchAppend/batchUpdate | — | COMPLETE |

## Phase 2 — Database Layer
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 2.1 | Schema definitions | SchemaDefinitions.gs — column layout for all 34 sheets | Phase 1 | NOT STARTED |
| 2.2 | Generic CRUD | Database.gs — batched getRows/insertRow/updateRow/findBy | 2.1 | NOT STARTED |
| 2.3 | Atomic counters | Sequence counter functions for INV/SR/PUR/PR/INS/INC numbering | 2.2, 1.4 | NOT STARTED |

## Phase 3 — Auth Service
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 3.1 | Password hashing | Salt generation + hash verification | Phase 2 | NOT STARTED |
| 3.2 | Login / session | AuthService.gs — login, session token issuance, token validation | 3.1 | NOT STARTED |
| 3.3 | Permission checking | checkPermission(role, module, action) | 3.2 | NOT STARTED |
| 3.4 | Login UI | Login screen inside Core.js | 3.2 | NOT STARTED |

## Phase 4 — Settings Service + Sheet Setup
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 4.1 | Sheet bootstrap | Script creating all 34 sheets with headers | Phase 2 | NOT STARTED |
| 4.2 | SettingsService.gs | Shop info, invoice config, installment defaults, system settings CRUD | 4.1 | NOT STARTED |
| 4.3 | Settings.js UI | All settings sections | 4.2, Phase 3 | NOT STARTED |

## Phase 5 — Product Domain
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 5.1 | ProductService.gs | CRUD, category/unit mgmt, stock adjustment, movement history | Phase 4 | NOT STARTED |
| 5.2 | Products.js UI | List, add/edit, stock adjustment popup, badges | 5.1 | NOT STARTED |

## Phase 6 — Customer Domain
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 6.1 | CustomerService.gs | CRUD, walk-in resolution, ledger writer | Phase 4 | NOT STARTED |
| 6.2 | AdvancePaymentService.gs (customer) | Overpayment prompt logic, advance balance updates | 6.1 | NOT STARTED |
| 6.3 | Customers.js UI | List, tabs, Receive Payment | 6.1, 6.2 | NOT STARTED |

## Phase 7 — Supplier Domain
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 7.1 | SupplierService.gs | CRUD, ledger writer | Phase 4 | NOT STARTED |
| 7.2 | AdvancePaymentService.gs (supplier) | Mirrored overpayment logic | 7.1 | NOT STARTED |
| 7.3 | Suppliers.js UI | List, tabs, Supplier Payment | 7.1, 7.2 | NOT STARTED |

## Phase 8 — Cash Session Service + POS UI
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 8.1 | CashSessionService.gs | Open/close session, CashIn/Out/Expected maintenance | Phase 4 | NOT STARTED |
| 8.2 | SalesService.gs — Complete Sale | Atomic 9-step transaction | 8.1, Phase 5, Phase 6, 2.3 | NOT STARTED |
| 8.3 | POS.js UI | Session gate, product grid, cart, Cash Change Calculator | 8.2 | NOT STARTED |
| 8.4 | Installment Sale popup (2A) | InstallmentService.gs (create) + popup UI | 8.2, 2.3 | NOT STARTED |

## Phase 9 — Sales Management
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 9.1 | SalesService.gs extensions | List/search/filter, View, Cancel, Duplicate | Phase 8 | NOT STARTED |
| 9.2 | SalesManagement.js UI | List, stats, view popup, actions | 9.1 | NOT STARTED |

## Phase 10 — Installment Domain
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 10.1 | InstallmentService.gs — Receive Installment | Schedule/collection/ledger/cash updates | 8.4, Phase 6 | NOT STARTED |
| 10.2 | Installment.js UI | Schedule view, collection UI, reminder badges | 10.1 | NOT STARTED |

## Phase 11 — Sales Return
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 11.1 | SalesReturnService.gs | Server-recomputed availability, refund methods, installment reversal | Phase 9, 10 | NOT STARTED |
| 11.2 | SalesReturn.js UI | Search/return cart/refund method | 11.1 | NOT STARTED |

## Phase 12 — Purchase Domain
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 12.1 | PurchaseService.gs | Create purchase, supplier advance offset | Phase 7, 5 | NOT STARTED |
| 12.2 | Purchases.js UI | New Purchase / History / Suppliers tabs | 12.1 | NOT STARTED |

## Phase 13 — Purchase Return
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 13.1 | PurchaseReturnService.gs | Server-recomputed availability, refund methods | Phase 12 | NOT STARTED |
| 13.2 | PurchaseReturns.js UI | Return search, return cart | 13.1 | NOT STARTED |

## Phase 14 — Expense Domain
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 14.1 | ExpenseService.gs | CRUD, cash-out on Cash payment, Admin-only delete | 8.1 | NOT STARTED |
| 14.2 | Expenses.js UI | List, add/edit, category quick-add | 14.1 | NOT STARTED |

## Phase 15 — Dashboard
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 15.1 | DashboardService.gs | 8 summary cards, recent lists | Phases 5–14 | NOT STARTED |
| 15.2 | Dashboard.js UI | Responsive grid, quick actions | 15.1 | NOT STARTED |

## Phase 16 — Reports
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 16.1 | ReportService.gs | All 10 reports | Phases 5–14 | NOT STARTED |
| 16.2 | Reports.js UI | Filters, Excel/PDF export | 16.1 | NOT STARTED |

## Phase 17 — Demo Data Loader
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 17.1 | Demo data generator | Idempotent, via real service calls | All prior | NOT STARTED |

## Phase 18 — Backup / Restore
| # | Task | Deliverable | Depends On | Status |
|---|------|-------------|------------|--------|
| 18.1 | Backup | Timestamped Drive copy, Backups log | Phase 4 | NOT STARTED |
| 18.2 | Restore | Super-Admin-only, confirmation, full replace warning | 18.1 | NOT STARTED |

---

## Build Rule Reminder

For every task above, delivery includes:
1. Server-side service code (.gs)
2. Client-side module code (.html + .js) where applicable
3. Database schema definition for sheets touched (if new)
4. Exact Apps Script project file structure
5. Update to CURRENT_STATE.md and this file's Status column

No task begins until the previous phase's dependencies show COMPLETE.
