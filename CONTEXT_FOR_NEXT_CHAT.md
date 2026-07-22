# CONTEXT_FOR_NEXT_CHAT.md — Retail ERP v3.0

**Purpose:** Read this first in any new chat before writing code. It tells you exactly where the build stands and what to do next.

**Last Updated:** 2026-07-22

---

## Where We Are

- SRS.md and claude_context.md have been read and are the source of truth for all architecture/business rules.
- MODULE_INDEX.md, CURRENT_STATE.md, TASK_BREAKDOWN.md are created and live in the project.
- **Phase 1 (Utilities Layer) is COMPLETE.** Files delivered:
  - `DateUtils.gs`
  - `ResponseEnvelope.gs`
  - `PhoneUtils.gs`
  - `LockUtils.gs`
  - `Validators.gs`
  - `SheetIO.gs`
- **Phase 2 (Database Layer) is underway. Task 2.1 is COMPLETE.** File delivered:
  - `SchemaDefinitions.gs` — column layout, types, primary keys, FK refs, status fields, and derived-field flags for all 34 sheets. Pure shape definition, no business logic, no writes.
- **Task 2.2 (Database.gs — generic CRUD) is the next task.** Not started yet.
- No Google Sheets have been created yet. No Apps Script project has been deployed yet.

## Build Rule (do not violate)

Build ONE numbered task from TASK_BREAKDOWN.md at a time. Do not generate code for multiple tasks in a single response. After finishing a task:
1. Mark it COMPLETE in TASK_BREAKDOWN.md
2. Update the matching row(s) in CURRENT_STATE.md
3. Update this file's "Where We Are" section

## Immediate Next Task

**Task 2.2 — Generic CRUD (Database.gs)**
- Build on `SheetIO.gs` (batched I/O) + `SchemaDefinitions.gs` (shape) to provide schema-aware create/read/update/find functions Services will call directly (e.g. `Database.insert('Customers', obj)`, `Database.findById('Products', id)`, `Database.update('Invoices', id, changes)`).
- Auto-generates primary keys, auto-stamps CreatedAt/UpdatedAt where those columns exist in the schema, and strips/ignores any derived-field values a caller tries to set directly (use `SchemaDefinitions.getDerivedFields()`).
- Still no business logic — validation and transaction composition stay in the Service layer. Database.gs only knows "this sheet has these columns, here's how to read/write rows by schema."
- Feeds Task 2.3 (atomic sequence counters, e.g. INV-#####) and Task 4.1 (sheet bootstrap script, which will call `SchemaDefinitions.getAllSheetNames()` + `getColumnNames()` directly).

## Key Constraints to Remember Every Session

- 4-layer architecture: Utilities → Database → Services → UI. No layer skipping.
- Every server function reachable from client returns `{success, data, error}` via `ResponseEnvelope.gs`.
- Never send a raw `Date` object through `google.script.run` — always run through `DateUtils.gs`.
- Every compound write uses `LockUtils.withLock()` — single lock, released in `finally`, no nesting.
- Phone number is the unique key for Customers/Suppliers — always normalize via `PhoneUtils.gs` before compare/lookup.
- No permanent deletes — Active/Inactive status only.
- Sheet reads/writes are always batched — no per-cell loops.

## PropertiesService Keys Reserved So Far

| Key | Owner | Purpose |
|---|---|---|
| `LOCK_TIMEOUT_MS` | LockUtils.gs | Bounded wait (ms) before "system busy" failure |

*(Will grow in Phase 2 with sequence-counter keys, e.g. `SEQ_INVOICE`, `SEQ_SALES_RETURN`, etc.)*
