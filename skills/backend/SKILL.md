---
name: backend
description: "Build Next.js route handlers, server actions and services with resource authorization and safe failure handling."
---

# backend

Trace the request to the actual service, data boundary, clients and tests. Keep secrets and privileged clients in server-only modules. Validate runtime configuration and reject malformed input at the boundary. Authenticate and authorize access to the specific resource on every mutation. Verify tenant ownership and handle stale or duplicate requests.

Keep transactions short. Make retryable operations idempotent, limit retries to transient failures and keep external side effects outside retried database callbacks. Bound pagination, timeouts and payload sizes. Return stable public errors. Never log raw tokens, connection strings or sensitive payloads.

Test invalid, unauthorized, forbidden, empty, conflicting and successful cases. Use an isolated database and synthetic mail in MailHog or the project's local capture inbox. Never release captured mail. Include sanitized request, response and persistence proof.
