# VitrineFlow

Marketplace web app for Burkina Faso (FCFA). This repository is being prepared for a production migration from the uploaded Vitrine source archive to Supabase and an official Orange Money API integration.

## Current status

- The source archive reviewed during the initial audit is not yet present in this GitHub repository.
- The current repository was empty at audit time.
- Supabase project currently has no tables in the public schema and no Edge Functions.
- The Orange Money merchant API contract and credentials have not yet been supplied. No payment is marked successful by client input, copied SMS, or USSD handoff.

## Target architecture

- React + TypeScript frontend.
- Supabase Auth, Postgres with Row Level Security, Storage and Realtime.
- Supabase Edge Functions for privileged operations and payment provider callbacks.
- Orange Money payment initiation and server-to-server status confirmation; webhook signature validation and idempotency.
- Secrets only in Supabase Edge Function secrets, never in browser code.

## Security principles

- A browser redirect, USSD dialer, client-submitted reference, or SMS text is not proof of payment.
- Orders are paid only after a trusted provider API response or authenticated provider callback is validated against merchant, amount, currency, and transaction reference.
- RLS is enabled for all exposed tables. Ownership checks are required on every user-owned row.
- Service-role and Orange Money secrets must never be shipped to the frontend.

## Audit findings from the supplied `vitrine.zip`

1. The payment verification UI can fabricate a successful verification record from a user-entered reference or pasted SMS.
2. The legacy SMS webhook accepts unauthenticated content and matches by phone/amount with a tolerance, which can publish the wrong listing.
3. The supplied Firestore rules allow unauthenticated creation, update and deletion of listings; favorites are not isolated to the authenticated owner.
4. The app still uses Firebase Admin/Firestore and contains MacroDroid/SMS payment flows.
5. The supplied server uses a hard-coded Firebase project/database and has no demonstrated production-grade rate limiting or webhook authentication.
6. The client contains extensive localStorage persistence; it must not be treated as an authorization or payment source of truth.

These findings are from static source inspection, not a penetration test. No claim of complete security or production readiness is made.

## Next required input

Provide the official Orange Money Burkina Faso merchant API documentation (sandbox and production), merchant onboarding details, authentication method, callback/signature specification, and test credentials through a secure secret manager—not in GitHub issues or chat. Also confirm the exact source archive/version to import into this repository.
