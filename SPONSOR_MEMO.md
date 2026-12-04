# Sponsor Memo: Homeward

**Product:** Homeward ([homeward-ccma.onrender.com](https://homeward-ccma.onrender.com)) · [Product Page](https://building-with-ai-f26.github.io/lmw8154-homeward/) · **Builder:** Laura Wendelin · NYU Stern · Data as of Dec 4, 2026

## 1. Recommendation: MAINTAIN
Keep Homeward live for 30 days at near-zero cost and test it with real Palisades families before investing or sunsetting. It works end to end, the AI summary scores 40/40 on my tests, and it costs about $0 a month to run. What's missing is use beyond my class and my own family.

## 2. Usage (PostHog, Nov 14 – Dec 4)
- **Visitors:** 19 unique visitors and 37 sessions, including mine; 17 on desktop, 2 on phones.
- **Workflow:** 8 visitors opened Decide (the workflow start). 6 changed their numbers or recovery pace, and 5 finished by asking for the AI summary (6 summaries in total).
- **Replays** (on since Dec 2): 8 recorded, 4 with real activity; the longest was 4.6 active minutes on Decide with 29 clicks. No console errors. Numbers are hidden from replays by design.
- **Feedback:** my parents (target users) flagged false precision and the missing "rebuild and live there" path; John (podmate) found Decide overwhelming, so it became four short steps.

## 3. Costs
| | Spend | Notes |
| :--- | :--- | :--- |
| Build tokens | $40 | Claude Pro, $20/month for two months |
| Runtime AI / API | $1.26 | OpenRouter, all time: 78 calls incl. tests; ~$0.01 a summary, $0.25 per completed workflow |
| Hosting | $0/month | Free tiers (Render, PostHog, GitHub Pages); AI capped at $4/month |
| My hours | 18.5 | 7 + 5 + 3 + 2 + 1.5 across five weekly builds |
| **Total** | **$41.26** | **plus 18.5 hours** |

## 4. What broke, and how I recovered
- **Rate limit passed locally, failed live:** 15 of 30 AI calls got through instead of 5, because behind Render's proxies one laptop looked like three visitors. Found by testing the live URL; fixed visitor identity and added app-wide caps.
- **The AI never invented a number but still misled:** it compared money from different years and called a $250K gap "nearly even." A 10-case eval caught it (29/40); moving the math into the app got 39/40, then 40/40 after review.
- **A stale cached script locked all four Decide steps** after a deploy. Caught by checking the live site; scripts now re-check on every visit.
- **Ops:** a PostHog key typo silently dropped every event until I checked it. A rollback drill restored the good version 1 min 47 s after the revert.

## 5. Risks and the next 30 days
**Risks.** Operational: a one-minute wake-up on the free tier, manual deploys, permit data from Nov 20 going stale. Security: one AI key ($4/month cap); rate limits reset on restart; users may read projections as advice. Cost: low; the real cost is my time.

**30-day plan.** Week 1: recruit 5–10 Palisades families through my parents' network and watch their replays. Week 2: build "rebuild and live there" (the top gap from the review) and re-run the eval. Week 3: monthly permit refresh and auto-deploy. Week 4: **invest** if at least 10 families finish Decide and 5 say it changed a conversation with their builder, CPA or insurer; otherwise **sunset** and archive the code, eval and data sources.
