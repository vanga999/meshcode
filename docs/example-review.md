# Sample review · Order confirmation on older clients

[Documentation](../README.md) · [简体中文](example-review.zh-CN.md)

This fictional report illustrates how to present evidence. No model or tests were run.

**Recommendation — Hold the release.** The API's new response value sends the older mobile client down its failure path after a successful confirmation. The evidence does not establish that the order failed or the customer was charged twice.

| Project | Base → target (illustrative short SHAs) | Scope |
| --- | --- | --- |
| Orders API | 14aba12 → 8f21caa | Review |
| Mobile | 93bd711 → 93bd711 | Context |
| Notifications | — | Exclude |

Requirement R-12 says deployed mobile clients must still display success after order confirmation. This review compares the release snapshot with the selected target revisions.

## F-01 · High risk · Newly introduced · Awaiting human verification

**Trigger** — An older client calls the confirmation endpoint. The order is confirmed and the API returns HTTP 200 with status CONFIRMED.

| Location | Evidence |
| --- | --- |
| Orders API 14aba12 · Confirm.ts line 41 | The old endpoint returns `{ status: "OK" }`. |
| Orders API 8f21caa · Confirm.ts line 41 | The new endpoint returns `{ status: "CONFIRMED" }`. |
| Mobile 93bd711 · OrderApi.ts lines 18–21 | The client calls the same endpoint and returns the response body unchanged. |
| Mobile 93bd711 · Checkout.ts lines 70–76 | Checkout shows success only when `status === "OK"`. Otherwise it shows a failure message and a retry button. |

**Impact path** — Checkout → confirmation endpoint → new status value → old condition evaluates to false → customer sees a failure message.

**Open questions** — Does the deployed gateway transform the response? Which mobile versions remain active? Retrying could generate more requests. Duplicate charges depend on payment idempotency, which this review did not cover.

**Suggested verification** — Connect the same old client to each API version with separate test orders. Record the response, screen message, and order state. The new API should still produce a success message. Test a rejected order as well to catch false success messages.

**Coverage** — Only the confirmation path was inspected in the mobile client. Notifications was excluded. No regression tests ran. The release owner decides how to preserve compatibility.
