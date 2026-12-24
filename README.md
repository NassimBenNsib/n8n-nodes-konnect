# n8n-nodes-konnect

![n8n-nodes-konnect: Konnect payments in your n8n workflows](https://raw.githubusercontent.com/NassimBenNsib/n8n-nodes-konnect/main/assets/banner.png)


> **Unofficial — not affiliated with, endorsed by, or supported by Konnect.**
> The Konnect name and logo belong to their owner and are used here only to identify the service this node connects to.

An [n8n](https://n8n.io) community node for [Konnect](https://konnect.network), the Tunisian payment gateway. Create payment links, check their status, and start workflows when a payment changes.

- [Installation](#installation)
- [Credentials](#credentials)
- [Operations](#operations)
- [Trigger](#trigger)
- [Testing in sandbox](#testing-in-sandbox)
- [Limitations](#limitations)
- [Development](#development)

## Installation

Requires **n8n 1.85 or newer** with community nodes enabled.

In n8n, go to **Settings → Community Nodes → Install** and enter `n8n-nodes-konnect`.
See the [n8n community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation/) for details.

## Credentials

1. In the Konnect dashboard ([sandbox](https://dashboard.sandbox.konnect.network) or [production](https://dashboard.konnect.network)), copy your **API key** and your **wallet ID**.
2. In n8n, create a **Konnect API** credential, paste the key and pick the matching **Environment**.

Sandbox and production keys are different: a key used with the wrong environment fails the connection test with *"Invalid API key for the selected environment"*.

## Operations

### Payment → Create

Creates a payment and returns:

| Field | Meaning |
|---|---|
| `payUrl` | Link to send to the payer |
| `paymentRef` | Payment ID, used by **Get** and the trigger |

**Amount In** chooses how the amount is read:

| Amount In | You type | Sent to Konnect |
|---|---|---|
| Major units (default) | `10.5` TND | `10500` millimes |
| Major units | `19.99` EUR / USD | `1999` centimes |
| Minor units | `10500` | `10500` (must be a whole number) |

Rounding is exact to the currency's smallest unit. The **Currency** you pick is always the currency charged.

Optional fields: type (immediate / partial), description, accepted payment methods (wallet, bank card, e-DINAR), lifespan in minutes, checkout form, add fees to amount, payer first name / last name / phone / email, order ID, webhook URL, theme.

### Payment → Get

Returns the payment (`status`, `amount`, `reachedAmount`, `expirationDate`, `orderId`, `transactions`, …) plus a `paid` flag that is `true` only when `status` is `completed`.

Konnect reports `completed` or `pending`; there is no "expired" status, so compare `expirationDate` yourself. For partial payments, compare `reachedAmount` with `amount`.

## Trigger

**Konnect Trigger** starts a workflow when Konnect reports a payment status change.

1. Add a **Konnect Trigger** node, enter your **Receiver Wallet ID**, and copy its **Production URL**.
2. In the **Konnect → Payment → Create** node, paste it into **Additional Fields → Webhook URL**.
3. Activate the workflow.

Konnect has no API to register webhooks, so the URL is passed with each payment.

Konnect's notification is not signed, and Konnect's payment lookup is not limited to your own wallet: with a valid key, a payment ID can belong to someone else's payment. So the trigger:

- reads only `payment_ref` and re-fetches the payment from the Konnect API, so a fake status can't be sent;
- starts the workflow only if the payment was made to **your** wallet (Receiver Wallet ID), so nobody can trigger it with a payment to their own wallet.

Before you ship an order, still check `amount` / `reachedAmount` and `orderId` against your own records: anyone can pay a small amount to your wallet with any order ID.

| Situation | Response to Konnect | Workflow |
|---|---|---|
| Payment found | 200 | Runs with the payment (and `paid`) |
| `payment_ref` missing, the payment does not exist, or it was paid to another wallet | 200 | Does not run |
| Konnect API unreachable, rate-limited, erroring, or the key is rejected | 500 | Does not run; Konnect may retry. n8n records a failed execution each time |
| **Only Completed Payments** is on and the payment is not completed | 200 | Does not run |

Konnect may notify more than once for the same payment (for example `pending`, then `completed`). To act only once, turn on **Only Completed Payments** and add n8n's **Remove Duplicates** node on `id`, or de-duplicate on `id` + `status`.

## Testing in sandbox

Select the **Sandbox** environment and pay with these test cards (sandbox only):

| Card | Number | Expiry | CVC | Result |
|---|---|---|---|---|
| Visa | 4509 2111 1111 1119 | 12/26 | 748 | Succeeds |
| MasterCard | 5440 2127 1111 1110 | 12/26 | 665 | Succeeds |
| MasterCard | 5471 2511 1111 1116 | 11/23 | 858 | Fails |

From Konnect's [environments page](https://docs.konnect.network/docs/en/overview/environments). If an expiry date has passed, check that page for new cards.

## Limitations

- Only what Konnect's public API documents: create and get payment, plus the payment notification. No refunds, transfers or wallet operations.
- The deprecated Konnect fields `successUrl`, `failUrl` and `silentWebhook` are not supported.

## Development

```bash
npm install
npm run dev     # starts n8n locally with this node loaded
npm test        # unit tests
npm run lint    # n8n community-node rules (strict)
npm run build
```

Releases are published from GitHub Actions with npm provenance (`.github/workflows/publish.yml`), as n8n requires for community nodes. One-time setup: add an npm Trusted Publisher for this repository, or an `NPM_TOKEN` secret. Then run `npm run release`.

## License

[MIT](LICENSE.md)
