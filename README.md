# AKAZI HUB

A job board for young people in Rwanda, built by NEURAL PIONEERS. Every job counts down to its application deadline.

## What it does

- **Jobs:** live deadline countdowns, search and filters, saved jobs and categories.
- **Accounts:** Worker, Job poster, Board team and Admin.
- **Employer verification:** employers give their TIN and RDB, RCA or RGB registration and are checked by the board team.
- **Application tracking:** 9 statuses, a progress tracker and a full history for every application.
  - Interviews can be scheduled, rescheduled or cancelled, then followed by offers and hiring.
  - Applications, CVs and status messages are encrypted so only the applicant and the employer can read them.
- **Recruitment dashboard:** filters, applicant profiles and CVs, private notes and a public response record.
- **Notification centre** for job seekers and employers.
- **Job Check:** checks adverts and links for scam signs and fake government look-alikes, and finds the same job on AKAZI HUB.
- **CV tailoring:** fits a CV to one job without adding anything untrue.

## Two ways it runs

| | On claude.ai (artifact) | On this website (Vercel) |
|---|---|---|
| Sign-in | Claude account | Demo accounts (switch in the bottom-left bar) |
| Data | Shared database, the same for every user | Kept in each visitor's browser only |
| Job Check AI verdict and CV tailoring | Yes (Claude) | Not yet. The link check and AKAZI HUB search work |

`demo-backend.js` provides a stand-in for Claude's services when the page is not running inside Claude. The real website needs:
- a database (for example Postgres)
- sign-in
- a server route that calls an AI model with an API key

## Files

- `index.html`: the whole site (HTML, CSS and JavaScript in one file)
- `demo-backend.js`: the in-browser demo data and the account switcher
- `vercel.json`: static hosting settings

## Run locally

Open `index.html` in a browser, or run `npx serve .` and open the address it prints.
