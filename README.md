# Cupid's Draft

Openers and pickup lines, chat scores, and a separate memory for each girl. Plain HTML, CSS and JavaScript: no build step and no framework.

## Put it online with GitHub Pages

1. Create a new public repository, for example `cupids-draft`.
2. Upload everything in this folder, keeping the folders as they are. `index.html` must be at the top level.
3. Open **Settings > Pages**, choose **Deploy from a branch**, pick `main` and `/ (root)`, then save.
4. After a minute or two it's live at `https://YOURNAME.github.io/cupids-draft/`.

To try it first, open `index.html` in a browser.

## Connect an AI

The built-in deck and the quick chat score work with no AI. For lines written for her, full scores and replies, open **Settings** on the site and choose one:

| Option | Good for | Watch out for |
|---|---|---|
| Google Gemini key | Free to start | Google uses free-tier content to improve its products |
| Claude API key | Best writing | Paid by use, so set a spending limit |
| My own server | Friends, without giving them a key | Ten minutes of setup, below |

**Never put an API key in these files.** Everything in a public repository, and everything GitHub Pages serves, can be read by anyone. A key typed into Settings stays in that browser and is sent only to the provider you chose.

### Your own server

`worker/worker.js` is a small Cloudflare Worker that holds the key.

1. In Cloudflare, create a Worker and paste in `worker.js`.
2. Add the secrets `APP_CODE` and either `ANTHROPIC_API_KEY` or `GEMINI_API_KEY`.
3. Add the variable `ALLOWED_ORIGIN`, set to `https://YOURNAME.github.io` with no slash at the end.
4. On the site, open Settings, choose **My own server**, and enter the Worker's address and the access code.

## Where the data lives

- Girls, notes, scores and your texting style are in the browser's local storage on that device. Chats and screenshots are not saved.
- Every site you host at `YOURNAME.github.io` shares the same local storage, so don't host scripts you don't trust there.
- Move to another device with **Settings > Download backup**, then **Restore backup**. Never commit a backup to the repository.

## Files

| File | What it does |
|---|---|
| `js/fluid.js` | The liquid background: a Navier-Stokes solver in WebGL2 |
| `js/stage.js` | Cupid, the arrow, the liquid heart, petals and card animations |
| `js/chat.js` | Reads WhatsApp exports and works out the numbers |
| `js/ai.js` | Talks to Gemini, Claude or your server |
| `js/deck.js` | The built-in lines. Add your own here |
| `js/app.js` | Screens, memories and prompts |
