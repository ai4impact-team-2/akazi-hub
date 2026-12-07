# AKAZI HUB

A job board for young people in Rwanda, built by NEURAL PIONEERS. Every job counts down to its application deadline.

## Project structure

```
index.html            Frontend: the whole website (HTML, CSS, JavaScript)
demo-backend.js       Frontend ↔ backend client (falls back to a browser-only demo if the backend isn't connected)
api/                  Backend: Vercel Functions (Node.js 22+)
  auth.js             Sign up, log in, log out, current user
  db.js               Documents: read, write, delete, with access rules and protected application history
  ai.js               Job Check and CV tailoring through Vercel AI Gateway
  profiles.js         Display names for user ids
  _lib/kv.js          Upstash Redis REST client (no dependencies)
  _lib/session.js     Password hashing (scrypt) and signed session cookies
  _lib/rules.js       Who may read or write each path
  _lib/seed.js        First-run sample listings and official notices
  _lib/http.js        JSON helpers
package.json
vercel.json
```

## Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Where it comes from |
|---|---|
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Added automatically when you connect an **Upstash for Redis** database (Vercel → Storage) |
| `SESSION_SECRET` | A long random string (at least 32 characters) used to sign login cookies |
| `AI_GATEWAY_MODEL` *(optional)* | Model ID for the AI assistant. Default: `anthropic/claude-sonnet-5.5` |
| `AI_GATEWAY_API_KEY` *(optional)* | Only needed outside Vercel. On Vercel the AI Gateway uses the deployment's OIDC token |
| `AI_REQUESTS_PER_HOUR` *(optional)* | AI requests allowed per user per hour. Default: 30 |

## Accounts and roles

- **The first account created becomes the board owner (Admin).**
- **Board team:** people pick the Board team account type, and the Admin approves them under Accounts & team. Approval gives them the board team tools.
- **Job posters:** employers' jobs stay hidden until the board team verifies the business.
- **Privacy:** applications, CVs and status messages are encrypted in the browser, so only the applicant and the employer can read them.
- **Protected history:** the server refuses any change to application history; entries can only be added.

## Local development

```
npm i -g vercel
vercel link
vercel env pull
vercel dev
```
