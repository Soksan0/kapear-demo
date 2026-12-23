# Kapear AI

Kapear checks intentionally submitted Telegram text and links and returns evidence and next steps in Khmer or English. The browser demo uses fictional examples and runs checks locally on the visitor’s device.

## Run on your Mac

Requires Node.js 24 or later. Run commands from this folder.

```sh
npm test
npm run import:feed
npm start
```

On a new checkout, run `npm ci` first. The Telegram QR reader needs macOS Vision. Compile it with `swiftc src/image-scan.swift -o data/image-scan` after importing the feed.

Open http://127.0.0.1:4177 for the browser demo. In another terminal, run:

```sh
npm run setup:secrets
npm run bot
```

The setup prompt hides input and saves secrets to an ignored, owner-readable local file. Use the BotFather token for `@KapearAI_bot`. Add a Gemini developer API key and a Google Cloud API key with Safe Browsing enabled for the full check. Press Enter to leave an unavailable provider unset. Missing external checks are shown explicitly and confirmed positives still take precedence. Use `GEMINI_MODEL` to select a supported Gemini model if needed.

The Mac must remain awake and connected for Telegram replies. Polling uses Telegram’s hosted API, so the Mac does not need an inbound port. The process refuses to connect to a different bot or take over an active webhook.

## Evidence and deployment

- The importer fetches only the official PhishTank feed and its approved CDN URL. The SQLite snapshot stores hashes of exact URL matches, verification times, source IDs, and reported targets. The importer discards live URLs after processing. An import that fails leaves the previous snapshot active. The command reuses imports less than 12 hours old. A snapshot older than 72 hours can still signal a positive match, but a miss is reported as incomplete.
- `npm run evidence` prints the import totals and the results of the fixed synthetic suite. These results measure local logic only. They do not estimate real-world accuracy or live Telegram latency.
- Gemini receives redacted text if configured. Redaction is best-effort. Optional Google Safe Browsing v5 receives four-byte hash prefixes. Kapear compares full hashes locally and never fetches submitted URLs.
- `npm run build` exports the browser demo to `dist/` with public snapshot counts only. Host its static files separately from the Telegram worker. Keep the bot and feed database on an always-on machine to provide durable replies. No API tokens, source indicators, or user messages belong in the static build.

Sources: [PhishTank developer feed](https://phishtank.org/developer_info.php), [Telegram Bot API](https://core.telegram.org/bots/api), [Google Safe Browsing permitted use and advisory](https://developers.google.com/safe-browsing/v4/usage-limits), and [Cambodia’s TRC Telegram advisory](https://www.trc.gov.kh/en/media/news-releases/7-news-release/).

## Pilot operations

- Run `node src/review.mjs invite` to create a one-time invitation. Share the resulting command with an intended tester. `node src/review.mjs counts` shows totals. `node src/review.mjs list` shows private redacted records locally.
- Review a sample with `node src/review.mjs review ID scam task group-a development`. The labels are `scam`, `benign`, `uncertain`, and `reject`. For benign samples, use `none` as the category placeholder. Assign related samples to the same campaign and split. Keep newly collected campaigns for later evaluation where possible.
- `node src/review.mjs export v1` outputs a private reviewed development snapshot. Review again before releasing anything. A later withdrawal removes the record from current exports. No report updates detection automatically.
- Evaluate synthetic text with `node src/benchmark.mjs`. Contextual rules are on by default. Set `KAPEAR_CANDIDATE_RULES=0` to roll back to the prior rules. The published confidence labels describe evidence strength, and synthetic results do not measure accuracy on real scam messages. Khmer and mixed-language fixtures still need independent review.
- OCR requires `tesseract`, English and Khmer trained data in `data/tessdata`, and the `configs/tsv` file. Keep `KAPEAR_SCREENSHOTS` off while `node src/media-benchmark.mjs` fails the quality gate. QR checks remain available. Voice, video, and document extraction are later stages.
