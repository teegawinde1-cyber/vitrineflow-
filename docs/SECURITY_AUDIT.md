# Security audit — initial static review

Date: 2026-12-28

## Findings in supplied archive

| Severity | Area | Finding | Required remediation |
|---|---|---|---|
| Critical | Payment verification UI | A typed reference can generate a local `verified` record without querying an operator. Pasted SMS text is also converted into a local success record. | Remove all client-side verification. Display only server-confirmed transaction state. |
| Critical | Legacy SMS webhook | `POST /api/paiements/sms` accepts caller-supplied SMS text without provider authentication. | Remove endpoint. Use the official Orange Money callback with documented signature/authentication. |
| Critical | Payment matching | Matching on partial reference or phone + amount (including tolerance) can attach a payment to the wrong listing. | Match exact merchant transaction IDs, amount, currency, merchant account and expected order. Enforce idempotency. |
| Critical | Firestore rules | Unauthenticated users can create/update/delete ads; favorites are not scoped to the authenticated owner. | Retire Firestore rules after migration; use tested Supabase RLS. |
| High | Backend | Firebase project/database are hard-coded and Firebase Admin is initialized without a clearly defined production credential flow. | Remove Firebase Admin after data migration; use Supabase server-side credentials. |
| High | Browser persistence | User/profile/listing/payment-adjacent data is persisted in localStorage. This is not an authorization boundary. | Keep only non-sensitive cache; authoritative user/order/payment state belongs on server. |
| Medium | PWA | A manifest is present, but this alone does not prove offline strategy, installability or security certification. | Validate HTTPS, icons, service worker, update lifecycle and Lighthouse/PWA checks. |
| Medium | Project metadata | README and package metadata still describe a Gemini/AI Studio starter. | Replace with VitrineFlow build/deploy documentation and remove unused Gemini packages once no code references remain. |

Static source review only. No claim of exhaustive vulnerability discovery, penetration test, production certification or 2,000 executed test cases.

## Supabase baseline deployed and verified

Migration `vitrineflow_initial_marketplace_schema` created:
- `profiles`
- `listings`
- `orders`
- `payment_transactions`

RLS is enabled on all four tables and verified from PostgreSQL metadata. Orders and payment transactions intentionally have no client write policies. Only server-side trusted functions may create orders or mutate payment status. Listing owners can create/edit/delete drafts; public users can read published listings.

The initial Supabase advisor flagged `public.rls_auto_enable()` because it is SECURITY DEFINER. A direct privilege check confirmed `anon` and `authenticated` do **not** have EXECUTE permission. A subsequent issues scan returned no findings at warning severity or above. The function was not modified.

## Orange Money integration gate

Orange Connect Burkina documents an online-payment API offering and sandbox onboarding. Access to production requires operator approval and credentials. The generic Orange Money Web Payment documentation does not list Burkina Faso among the currently named countries for that specific product; use the Burkina Faso Orange Connect product documentation and merchant contract as the source of truth. Do not assume the generic M-Payment endpoint or a USSD deep link is an API.

Implementation must wait for:
- exact API product and version enabled for the merchant account in Burkina Faso;
- sandbox base URL and authentication/token contract;
- payment-initiation request/response schema;
- transaction status lookup endpoint;
- callback URL and signature verification rules;
- refund/cancellation behavior and test credentials.

Secrets must be set in Supabase Edge Function secrets, never committed to GitHub or sent in frontend variables.
