# Ko-fi webhook

The Cloudflare Worker receives Ko-fi's form-encoded `POST /webhook` and publishes the names via `GET /supporters`. It stores only public tip display names, with one entry per normalized name. The public response contains only an array of names.

Deploy `worker.mjs` on Cloudflare Workers with a D1 database bound as `DB`. Apply `schema.sql` to that database. In the Worker's settings, create the secret `KOFI_VERIFICATION_TOKEN` using the value shown in Ko-fi. Point Ko-fi's **Webhook URL** to `https://dm32-kofi-supporters.rkurogata.workers.dev/webhook`. If the host changes, update the feed URL in `static/js/kofi-supporters.js` and refresh the asset versions.

## Privacy requests

Visitors retrieve the public name list only when they choose to view it. Ko-fi sends notifications separately. Never log webhook bodies or ask for tokens, payment details or receipts in a public issue.

For a verified removal request, use the private support channel. Match the display name in D1, then remove that exact row using a bound parameter for its stored name_key. Verify the name is absent from the public feed. Tell the requester that another public tip using that name may add it again. They can choose private visibility on Ko-fi. Removing a name here does not remove Ko-fi's own records.
