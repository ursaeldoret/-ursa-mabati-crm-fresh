URSA MABATI CRM FRESH — DEPLOYMENT FILES

This package deploys the standalone single-user CRM Worker. The Worker serves its own HTML interface and creates its required D1 tables automatically on first request.

IMPORTANT
- This is the fresh Worker: ursa-mabati-crm-fresh
- It uses the fresh D1 database: ursa-mabati-crm-fresh
- D1 binding name: DB
- Database ID in wrangler.toml: e55a9149-e258-4781-a363-a470917cd240
- Do not connect this package to the old ursa-mabati-crm Worker or old D1 database.

FILES
- worker.js: application, API, secure single-user login, CRM interface
- wrangler.toml: Worker and D1 deployment configuration

REQUIRED CLOUDFLARE SECRETS
- APP_PASSWORD: the password already configured on the new Worker
- SESSION_SECRET: a separate random secret (recommended; if absent, this version falls back to APP_PASSWORD for session signing)

LOGIN EMAIL
The default login email is ursaeldoret@gmail.com.

The app starts with empty D1 tables. It does not import the demo records from the separate Gemini HTML file.
