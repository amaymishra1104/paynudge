# PayNudge
Claude writes the invoice and reminders. PayNudge hosts the page, tracks it and follows up. No AI inside.

## Run
`npm start` (http://localhost:3000), `npm test`

## Deploy (Render)
1. Push to GitHub. New Web Service, start command `npm start`.
2. Create a free Upstash Redis database and set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Without it, data is lost on each redeploy or restart.
3. Set `BASE_URL` to your https URL (no trailing slash).

## Connect to Claude
Open the site, create a workspace, copy the connector URL, add it in Claude under Settings > Connectors > Add custom connector.

## Submit
Video link, live app link, MCP link with the steps above. Give reviewers a fresh workspace.

## 5-minute video
- 0:00 Who: Amay, final-year CSIT, AI/ML research intern at IIT Ropar.
- 0:45 Best work: Kaggle Datasets Expert, rank 328 of 12,280 (show profile).
- 1:15 Why: freelancers and small agencies get paid late and hate chasing. Claude forgets after the chat; PayNudge stays live, shows the right reminder by age, records views and promises.
- 2:15 Demo: prompt Claude, open client page, promise a date, edit in dashboard, ask "whom should I chase?"
- 4:15 Money (assumptions, check them): hosting about $7/month shared by all users; price ₹299/month (billing not built); first 100 from freelancer communities and direct outreach; year 1: 500 paying; year 3: payment gateway and auto-send.

## Next steps (for Antigravity)
Auto-send through WhatsApp/email API, payment verification (UPI links cannot confirm payment), billing, rate limits, a real database (current store is one JSON blob, one instance only).
