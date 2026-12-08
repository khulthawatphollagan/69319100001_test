# Security Specification: Retail Inventory & Stock Management

## 1. Data Invariants
1. **Owner Isolation**: Every `products` and `transactions` document must carry an `ownerId` matching `request.auth.uid` (with verified email), preventing cross-tenant reads, writes, or scraping.
2. **Strict Schema Integrity**: All documents must contain exact required keys with bounded string lengths, positive non-negative numeric ranges, and valid ID formats (`^[a-zA-Z0-9_\-]+$`). No extra shadow fields are permitted.
3. **Immutable Audit Trail**: `transactions` records can only be created atomically inside a Firestore transaction alongside a simultaneous update to the parent `products/{productId}` document (`getAfter` verifies `updatedAt == request.time`), and `transactions` can never be updated or deleted by clients.
4. **Role Escalation Prevention**: Users creating `/users/{userId}` can only assign `role: "owner"` and cannot self-assign `"admin"`.
5. **Temporal Integrity**: All `createdAt`, `updatedAt`, and `timestamp` fields must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Product Read/Write**: Unauthenticated `get` or `create` on `/products/prod_1`.
2. **Unverified Email Spoofing**: Authenticated user with `email_verified: false` (even matching admin email) attempting write on `/products/prod_1`.
3. **Cross-Tenant List Scraping**: User B running `list` query on `/products` without `where('ownerId', '==', userB.uid)`.
4. **Identity Spoofing on Product Create**: User A creating `/products/prod_1` with `ownerId: "user_B"`.
5. **Shadow Field Injection**: User A creating `/products/prod_1` with extra field `isAdminApproved: true`.
6. **Negative Stock Manipulation**: Updating `/products/prod_1` with `stock: -5`.
7. **Immutable Field Tampering**: Updating `/products/prod_1` to alter `createdAt` or `ownerId`.
8. **Combined Metadata + Stock Bypass**: Updating both `name` and `stock` in one non-transactional update bypassing action-based `affectedKeys().hasOnly(...)`.
9. **Orphaned Transaction Injection**: Creating `/transactions/tx_1` referencing a non-existent `productId` or another user's `productId`.
10. **Non-Atomic Transaction Forgery**: Creating `/transactions/tx_1` outside a batch/transaction where the parent product's `updatedAt` is not updated to `request.time`.
11. **Transaction Log Tampering**: Attempting `update` or `delete` on `/transactions/tx_1`.
12. **Privilege Escalation & ID Poisoning**: Creating `/users/user_A` with `role: "admin"`, or creating `/products/<2000-char-id>` to exhaust resources.
