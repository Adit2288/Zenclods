# Zenclods

**Week 4** · [Member 1 — Access](docs/1-Access.md) · [Member 2 — Police](docs/2-Police.md) · [Member 3 — Consumer](docs/3-Consumer.md) · [Member 4 — Safety](docs/4-Safety.md)

A civic reporting project for Bangladesh. React and Tailwind run in the browser. Spring Boot handles REST requests, authorization and database transactions. Spring Data JPA manages accounts, Spring JDBC runs the workflow queries and Flyway versions the MySQL schema.

## Start on Windows

Open this folder in VS Code. Install JDK 17 or 21, Maven 3.9, Node.js 22.12 or 24, Python 3.10+ and Docker Desktop with Compose. An existing MySQL 8 installation can replace Docker.

In **Terminal → New Terminal** run the following once.

```powershell
python setup.py
docker compose up -d --wait
mvn spring-boot:run
```

The setup script asks for your administrator email and writes random local secrets in .env. If you prefer manual setup, copy .env.example to .env and fill in the first six values. JWT_SECRET and NID_SECRET must be independent random strings, each at least 32 bytes. Do not replace them on subsequent weeks.

With an existing MySQL installation, skip Docker. Create an empty database named zenclods, grant a dedicated local database user schema and data privileges on that database, and put that user's details in .env. If necessary, set DB_URL to the complete JDBC URL. The default assumes localhost on port 3306. Keep .env in plain Java properties format without quotes or export statements.

In a **second terminal** run the frontend.

```powershell
cd web
npm.cmd ci
npm.cmd run dev
```

Open http://localhost:5173 and select **Sign in**. The Vite proxy directs API and OAuth callback requests to Spring on port 8080. Use the same hostname throughout. For a release check run `mvn clean package` from the root and `npm.cmd run build` from web. The two builds are separate. A hosted setup needs HTTPS, a reverse proxy for /api and /auth/callback, and APP_URL set to the public origin.

## First login and data

1. Use ADMIN_EMAIL and ADMIN_PASSWORD from your own .env. The first launch creates just the administrator in an empty account table. Save that password privately and remove ADMIN_PASSWORD from .env after setup. Changing this variable later does not change an existing account. Ctrl+Alt+A or five quick logo clicks on the landing screen opens the administrator login.
2. In Jurisdictions, create districts and stations with accurate coordinates. Routing uses the nearest configured station, which may differ from an official boundary.
3. Register individual accounts. In Accounts, assign Police by station or DNCRP by district. A role change invalidates prior sessions. Sign in again after reassignment. All accounts in the same officer jurisdiction can review its queue.
4. Each checkout has its own private .env. Each new database needs one initial admin. No public demo accounts, products, reports, synthetic users or sample payments are loaded. For class testing, use fictional identifiers and harmless documents. This system is independent of government systems.
5. After applying a weekly update, stop and restart both processes, run npm.cmd ci again, and retain the same database and keys. Flyway applies new scripts in src/main/resources/db/migration in order. Never edit a migration that has already run or downgrade the running app to an earlier schema. Back up the database before upgrading.

## Social login and recovery

Only the backend reads secrets. Add these pairs to .env, then restart Spring. Configure each provider with the matching callback shown below for local testing. If a provider requires a public HTTPS domain, replace the origin in APP_URL and its callback registration together. Do not reuse a callback from a different deployment.

| Provider | Private configuration | Local callback |
| --- | --- | --- |
| Google | GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET | http://localhost:5173/auth/callback/google |
| Facebook | FACEBOOK_APP_ID and FACEBOOK_APP_SECRET | http://localhost:5173/auth/callback/facebook |
| X | X_CLIENT_ID and X_CLIENT_SECRET | http://localhost:5173/auth/callback/x |

The JWT signing key belongs to this server. Provider secrets are separate. Google and X use a code verifier. Every callback checks provider-bound session state. Each provider identity creates its own citizen account, keyed by provider and subject. There is no automatic cross-provider email linking. Social users can submit their NID in Profile. Email reset requires SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and MAIL_FROM. It sends a single-use link valid for 15 minutes to registered local users.

## Database review and tests

Each file in docs shows one member's responsibilities and test cases. Inspect schema files alongside the read-only queries in database. The optional tests/verify.py runs against a live, **disposable** local installation and writes test records. Run it only with a separate test database, never the team's working database. Start Spring on port 8080 with that test database. Supply that test administrator's email and password when prompted.

```powershell
python tests/verify.py --isolated
```

The tests use Python's standard library. Provider credentials and outbound mail are unnecessary. The tested integrations use a database and local HTTP requests. External providers, hardware permissions and delivery to real recipients require separate acceptance testing.

## Before sharing

Review git status and git diff --cached. Keep secrets, SQL dumps, attachments and personal records out of Git. Protect all production traffic with TLS, restrict administration, add rate limiting, malware scanning and a data retention policy before considering public use. NID checking is a format check and a manual review record, without a government identity lookup. No official dispatch or payment channel is connected.
