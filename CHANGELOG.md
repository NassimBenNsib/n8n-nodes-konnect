# Changelog

## 0.1.0

- Konnect API credential (API key + sandbox/production environment) with a connection test.
- Konnect node: Payment → Create (amount in major or minor units, all optional Konnect fields) and Payment → Get (adds a `paid` flag).
- Konnect Trigger: receives Konnect's payment notification, re-checks the payment with the Konnect API, optional "Only Completed Payments" filter.
