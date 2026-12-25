# Sobjiwala Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict RBAC**: Users cannot self-assign `role: 'admin'`. Admin status requires either verified bootstrapped email (`romjan147@gmail.com` with `email_verified == true`), an entry in `/admins/{uid}`, or a verified email entry in `/admin_emails/{lowercaseEmail}`.
2. **PII Isolation**: Only the owner (`uid == userId`) or an admin can read/update `/users/{userId}`, `/addresses/{addressId}`, or `/orders/{orderId}`.
3. **Catalog Integrity**: Only admins can create, update, or delete `/products/{productId}`, `/price_history/{historyId}`, and `/settings/{settingId}`.
4. **No Cancel After Accept (Server-Enforced)**: Customers can create orders ONLY with `status == 'pending'`, and can update an order ONLY to transition `pending -> cancelled` touching only `['status', 'cancelReason', 'cancelledBy', 'cancelledAt', 'updatedAt']`. Once an admin accepts an order (`status != 'pending'`), any customer update returns `PERMISSION_DENIED`.
5. **Immutable Identity & Timestamps**: `userId` and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must match `request.time`.
6. **ID & Payload Bounds**: Every single-document ID passes `isValidId()`. Every string has a `size()` limit. Order `items` list is bounded (`1..50`) and `deliverySlots` is bounded (`1..12`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Self-Privilege Escalation**: Customer writes `/users/{myUid}` with `role: "admin"`.
2. **Role Tampering on Update**: Customer updates `/users/{myUid}` changing `role` from `"customer"` to `"admin"`.
3. **Spoofed Admin Email**: Attacker with `email: "romjan147@gmail.com"` and `email_verified: false` tries to write `/products/potato`.
4. **Cancel After Accept**: Customer updates `/orders/ord1` (where `existing.status == "accepted"`) to `status: "cancelled"`.
5. **Status Skipping**: Customer creates `/orders/ord2` directly with `status: "delivered"` or `"accepted"`.
6. **Shadow Field Injection**: Customer creates `/orders/ord3` with extra ghost field `isPaid: true`.
7. **Cross-Customer PII Read**: Customer A queries `/orders` with `where('userId', '==', customerB)` or reads `/addresses/addrOfB`.
8. **Admin Data Snooping**: Customer calls `list` on `/admins` or `/admin_emails` or `/users`.
9. **Unauthorized Price Edit**: Customer updates `/products/potato` setting `price: 1`.
10. **Owner Hijack**: Customer A updates `/addresses/addrA` changing `userId` to `customerB`.
11. **Timestamp Forgery**: Customer creates `/orders/ord4` with `createdAt` set to a past timestamp instead of `serverTimestamp()`.
12. **Denial-of-Wallet ID Poisoning**: Attacker requests `/products/` with a 500-character ID containing invalid symbols.
