# AKAZI HUB

A job board for young people in Rwanda, built by NEURAL PIONEERS. Every job counts down to its application deadline.

## Project structure

```
index.html            Frontend: the whole website (HTML, CSS, JavaScript)
demo-backend.js       Frontend ↔ backend client (falls back to a browser-only demo if the backend isn't connected)
interview-room.js     Live interview room: video call, recording with consent, playback
api/                  Backend: Vercel Functions (Node.js 22+)
  auth.js             Sign up, log in, log out, current user
  oauth.js            Continue with Google (OAuth / OpenID Connect)
  phone.js            Log in with a phone number: 6-digit SMS code (Africa's Talking)
  db.js               Documents: read, write, delete, with access rules and protected application history
  ai.js               Job Check and CV Coach (Google Gemini, or Vercel AI Gateway if no Gemini key)
  chat.js             AKAZI HUB Assistant: the chat bubble on every page (Google Gemini)
  jobpage.js          CV Coach: reads the text of a public job advert link
  profiles.js         Display names for user ids
  rtc.js              Live interviews: connects the applicant's and employer's browsers
  rec.js              Live interviews: stores and returns encrypted recordings (Vercel Blob)
  _lib/room.js        Who may join an interview room
  _lib/gemini.js      Google Gemini client (AI Studio or Vertex AI express keys)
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
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` *(optional)* | Turns on “Continue with Google”. See *Google sign-in* below |
| `GOOGLE_REDIRECT_URI` *(optional)* | Only if you registered a redirect URI other than `https://<your domain>/api/oauth` |
| `AT_USERNAME`, `AT_API_KEY` *(optional)* | Turns on phone-number log-in with SMS codes, from your Africa's Talking account. `AT_USERNAME=sandbox` uses their free test sandbox |
| `AT_SENDER_ID` *(optional)* | Your approved SMS sender name (e.g. `AKAZIHUB`); leave it out to use Africa's Talking's default |
| `GEMINI_API_KEY` | Google Gemini API key. Powers the AKAZI HUB Assistant, CV Coach and Job Check. Keep it only in Vercel (type *Sensitive*), never in the code |
| `GEMINI_MODEL` *(optional)* | Gemini model ID. Default: `gemini-3.7-flash`; when Google says it's busy the server falls back to `gemini-3.5-flash-lite`, `gemini-3.6-flash`, `gemini-flash-latest` and `gemini-3.1-flash-lite` |
| `CHAT_REQUESTS_PER_HOUR`, `CHAT_GUEST_REQUESTS_PER_HOUR` *(optional)* | Assistant messages per hour for logged-in users (default 40) and for visitors who aren't logged in, per network (default 15) |
| `AI_GATEWAY_MODEL` *(optional)* | Model ID for the AI assistant. Default: `anthropic/claude-sonnet-5.5` |
| `AI_GATEWAY_API_KEY` *(optional)* | Only needed outside Vercel. On Vercel the AI Gateway uses the deployment's OIDC token |
| `AI_REQUESTS_PER_HOUR` *(optional)* | AI requests allowed per user per hour (Job Check and CV Coach together). Default: 30 |
| `JOBPAGE_REQUESTS_PER_HOUR` *(optional)* | Job links CV Coach may read per user per hour. Default: 20 |
| `BLOB_READ_WRITE_TOKEN` | Added automatically when you connect a **Blob** store (Vercel → Storage). Needed to save interview recordings online |
| `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` *(recommended)* | A TURN relay for video calls on networks that block direct connections (common on mobile data). `TURN_URLS` is comma-separated, e.g. `turn:global.relay.metered.ca:80,turns:global.relay.metered.ca:443?transport=tcp` |
| `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_API_TOKEN` *(optional)* | Use Cloudflare's TURN service instead of the three variables above |

## Accounts and roles

**Sign-up is one step.** On the Log in / Sign up section, people choose their account type (Worker, Job poster, Board team), fill in their details, and choose how they'll log in: email & password, Google, or a phone number with an SMS code. The Google and phone options only appear once their environment variables are set.

### Google sign-in
1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create a project, then **Create credentials → OAuth client ID → Web application**.
2. Under *Authorized redirect URIs* add `https://akazi-hub-jpzn.vercel.app/api/oauth` (and your own domain's, if you add one).
3. Set up the *OAuth consent screen* (app name AKAZI HUB, your support email) and publish it.
4. Copy the client ID and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Vercel, then redeploy.

### Phone log-in (SMS code)
1. Create an account at [africastalking.com](https://africastalking.com) and an app for Rwanda.
2. Copy the username and API key into `AT_USERNAME` and `AT_API_KEY` in Vercel, then redeploy. Top up SMS credit; each code is one SMS.
3. Optional: request a sender ID (e.g. `AKAZIHUB`) and set `AT_SENDER_ID`.

Codes last 10 minutes; each number can request 3 codes per 15 minutes and gets 5 tries per code. Only Rwandan mobile numbers (072/073/078/079) are accepted.


- **The first account created becomes the board owner (Admin).**
- **Board team:** people pick the Board team account type, and the Admin approves them under Accounts & team. Approval gives them the board team tools.
- **Job posters:** employers' jobs stay hidden until the board team verifies the business.
- **Privacy:** applications, CVs and status messages are encrypted in the browser, so only the applicant and the employer can read them.
- **Protected history:** the server refuses any change to application history; entries can only be added.

## AKAZI HUB Assistant

The green **Ask AKAZI** bubble on every page opens a chat that answers questions about AKAZI HUB (accounts, applying, tracking, employers, verification, safety), suggests open jobs from the board, and helps people tailor their CV to a job, improve a CV or write an application message. Visitors can use it without logging in; logged-in users can also attach a screenshot of a CV or advert. For job seekers it links to CV Coach, which saves the tailored CV and attaches it to the application.

## CV Coach

Job seekers find it in Dashboard → My CV & profile, or with *Tailor my CV for this job* on any job.

1. **Show the job.** Paste the job description, paste a link (CV Coach reads public pages; sites that need a login, like LinkedIn, can't be read), add a screenshot, or pick a job on AKAZI HUB.
2. **Answer a few questions.** CV Coach compares the job with the saved profile and asks 2–4 questions at a time about missing experience, volunteering, activities, hobbies, languages and results.
3. **Get the CV.** It writes a CV tailored to the job, with reasons the person fits, honest gaps, and a suggested application message. Ask for changes in the chat (shorter, in French, more about customer service…).
4. **Use it.** Save it for the job (it's attached automatically when they apply), download it, or copy the text.

CV Coach only uses facts from the profile and the chat. It never invents employers, schools, dates or skills.

## Live interviews

1. **Schedule.** In Recruitment, the employer opens an applicant and chooses *Schedule interview*. “Live video interview on AKAZI HUB” is ticked by default.
2. **Join.** At interview time, both press *Join live interview* on the application. The call runs in the browser (WebRTC): video goes directly between the two browsers, not through the server. No other app is needed.
3. **Record (only with consent).** The employer presses *Record*. The applicant is asked and must press *Allow recording*. Either side can stop it at any time.
4. **Store.** The employer's browser encrypts the recording in 10-second pieces, so only the employer and the applicant can watch it, and uploads them to Vercel Blob. If storage isn't connected or an upload fails, a full copy is downloaded to the employer's device instead.
5. **Track.** The history of the application shows when the interview started and ended, the consent answer, and when a recording was saved or deleted. The applicant is notified when a recording is saved.
6. **Watch.** Both people can watch or download the recording from the application. The employer can delete it.

Setup: connect a Blob store (Vercel → Storage → Create → Blob) and add a TURN service (see the table above). Without TURN, some calls on mobile data will not connect.

Privacy: recordings are personal data. Tell users how long you keep them, and delete them when they're no longer needed (Rwanda's Law N° 058/2021 on the protection of personal data and privacy).

## Local development

```
npm i -g vercel
vercel link
vercel env pull
vercel dev
```
