# Membership finance settings

Annual & Permanent · Finance → View ledger → Edit account settings saves to the selected RHPMembership document. The protected finance endpoint accepts only TenantId and OutstandingDebtA/B/C. The amounts are AUD decimals, including zero, with at most two decimal places. These schema fields are private, so the existing public membership Content API does not expose them; Strapi's Content Manager and the protected finance endpoint can still access them.

Existing Annual and Permanent memberships receive missing values only: A = 0, B = 3872, C = 1936. TenantId defaults to RHP-{padded site}-A for Annual and RHP-{padded site}-P for Permanent. Existing custom values are retained. The frontend uses the same defaults for new memberships until their settings are saved. Custom IDs remain unchanged when a membership type changes.

The summary and total use the selected membership's amounts; all recorded payments are subtracted once from A+B+C as before. Changing these settings does not create or alter ledger transactions. Historical reconciliation and transaction balances retain their existing meaning.

The website publishes static files only. All server changes, schema checks and offline imports belong to DreamOverseas/strapi-media360.
