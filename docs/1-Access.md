# Member 1 · Identity and administration

The complex work is account ownership and revocation across password and social sign-in. Six tables hold jurisdictions, accounts, external identities, recovery tokens and the audit trail.

- Follow Identity, Security, Social and Account in the Java package. The React entry page, profile, accounts and jurisdiction editors use the same API.
- Explain why a unique provider and subject pair prevents accidental account merging. Show the unique NID digest, BCrypt password hash, reset token expiry and per-account revision check on each signed request.
- Register two citizens and promote one to an officer. Check that the old session gets a 401, and the other citizen receives 403 on the accounts API. Show the role update in the audit log.
- Sign out invalidates existing sessions for that account. Use the activity export to review the most recent 500 events. Manual NID review requires an independent check.
