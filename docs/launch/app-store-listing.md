# App Store submission package — v1.0.0

Drafted 2026-12-11 for the anonymous-only v1 (no Sign in with Apple, no
expert-review gate). Paste-ready values for App Store Connect, plus the
blockers that must be fixed before the build is submitted.

---

## 0. Blockers — fix before submitting

| # | Blocker | Why it blocks | Fix |
|---|---|---|---|
| B1 | **No explicit consent before data goes to Gemini** | Guideline 5.1.2(i) (Nov 2025) requires apps to disclose and get explicit permission before sharing personal data with third-party AI. Ask Krishna sends the user's first name, interests, familiarity, and relevant reflections to Google. A footer disclaimer is not consent. | One-time consent sheet on first Ask Krishna open (tab + reader FAB): what is sent, to whom (Google Gemini), "Allow" / "Not now". Persist on a new append-only key; "Not now" leaves the chat closed. Revocable in Settings → Account & data. |
| B2 | **Privacy policy is out of date** (last updated 21 Jul 2026) | The policy must match the app and the privacy labels. | Edit `site/privacy-policy.html`, then publish to `gh-pages`. Three false or incomplete statements: (a) "we do not operate a push-notification server" is false since build 16 (push token stored in `push_registration`, win-back push function exists); (b) "Export a backup … You → Account & data" is false — DataManagementScreen has no export, only delete; (c) Gemini: say plainly that the app uses Google's **free** Gemini API tier, under whose terms Google may use submitted content to improve its products and human reviewers may read it. Also add the B1 consent. |
| B3 | **No Support URL** | Required field in App Store Connect. | Add `site/support.html` (contact email + 4–5 FAQs: progress on new phone, deleting data, AI accuracy, reporting a content error) and publish to `gh-pages`. |
| B4 | **iPad** — `supportsTablet: true` | iPad support needs 13" iPad screenshots, and App Review tests on iPad. The layouts have never been QA'd there. | **Recommended:** set `supportsTablet: false` for v1 (in `app.config.js` and in `ios/Dharma.xcodeproj` `TARGETED_DEVICE_FAMILY = 1`). This is allowed while the app has never been on the store; once iPad is offered on a live version it can't be taken back. |

B1 and B4 are native or JS changes, so they ship in **build 17**.

---

## 1. App information

| Field | Value |
|---|---|
| Name (30) | Dharma - Hindu Companion |
| Subtitle (30) | Learn Hinduism, one step a day *(28)* |
| Primary category | Education |
| Secondary category | Lifestyle |
| Bundle id | com.tushargarg.dharma |
| Version | 1.0.0 |
| Copyright | © 2026 Tushar Garg |
| Price | Free (no in-app purchases) |
| Privacy Policy URL | https://tgarg93.github.io/bhagavad-gita-app/privacy-policy.html |
| Support URL | https://tgarg93.github.io/bhagavad-gita-app/support.html *(B3)* |
| Content rights | Does not contain third-party content requiring rights. Scripture translations are original or public domain; cover art is commissioned/generated for the app. **Confirm before ticking.** |

**Keywords** (97/100 chars — words already in the name, like "Dharma" and "Hindu", are indexed anyway, so they're not repeated):

```
hinduism,bhagavad gita,krishna,vedas,upanishads,ramayana,diwali,festivals,mantra,puja,karma,shiva
```

**Promotional text** (170 max; editable any time without review):

> Grew up around Hindu festivals but never learned the why? Start with eight short parts that explain what Hinduism actually is, then read the whole Bhagavad Gita.

---

## 2. Description

> Dharma is a calm, clear guide to Hinduism for people who want to understand the tradition they grew up near, or are curious about for the first time.
>
> START WITH THE FOUNDATIONS
> Eight short parts answer the questions most people never get answered: What is Hinduism? Who are the gods, and how do they relate? Where are the stories written down? What do karma, dharma and moksha actually mean? Each part is a series of bite-sized cards with diagrams and a narrated read-along, and ends with a short check of what you've learned.
>
> A GUIDED JOURNEY
> Move from Foundations into the great ideas, the gods and goddesses, the festivals, the epics and the scriptures. The journey suggests an order but never locks anything. As you learn, you grow from Jigyasu (the curious one) toward Guru.
>
> THE BHAGAVAD GITA, ALL 700 VERSES
> Read every verse with Sanskrit, transliteration and a clear English meaning, or follow the narrative edition chapter by chapter.
>
> FESTIVALS, EXPLAINED
> Diwali, Holi, Navratri, Janmashtami, Ganesh Chaturthi and more: the story underneath each one, why it's celebrated the way it is, and what the rituals mean.
>
> DAILY CHAI
> One small idea each day: a verse, a "why do we…?" answer about an everyday practice, or a festival on the horizon.
>
> ASK KRISHNA
> Ask questions about what you're reading and get a reflective answer inspired by Krishna's teachings in the Gita. Ask Krishna is an AI feature. It is not a real person, a priest, or a substitute for professional advice.
>
> GROUNDED IN THE TEXTS
> Every teaching is traced to a named source (the Gita, the Upanishads, the Ramayana, the Puranas), with citations you can read. Where a practice has no scriptural basis, we say so. Customs vary by family and region, and the app says that too.
>
> No ads. No account required. Your progress is backed up automatically and can be deleted at any time.

*Check against the shipped build before pasting:* the "700 verses" claim (the data has 701 entries), the festival list, and the Jigyasu → Guru level names.

---

## 3. App Privacy ("nutrition labels")

**Tracking: No** — no data is used to track users across other companies' apps or sites, and there is no ad SDK and no IDFA.

| Data type (Apple category) | What it is in Dharma | Purposes | Linked to user? |
|---|---|---|---|
| Contact Info → **Name** | Optional first name in the profile; synced (never sent to Gemini) | App Functionality, Product Personalization | Yes |
| Sensitive Info | Religious/philosophical: family tradition (`familyStream`), intentions, interests | App Functionality, Product Personalization | Yes |
| User Content → **Other User Content** | Reflections, study notes, Ask Krishna messages (sent to Gemini; not stored by us) | App Functionality | Yes |
| Identifiers → **User ID** | Anonymous Supabase account id | App Functionality | Yes |
| Identifiers → **Device ID** | Expo push token (win-back reminder); PostHog random install id | App Functionality, Analytics | No |
| Usage Data → **Product Interaction** | PostHog events (lesson completed, screen opened — ids/counts only) | Analytics | No |
| Diagnostics → **Crash Data** | Sentry crash reports | App Functionality | No |
| Diagnostics → **Other Diagnostic Data** | Sentry backend-failure reports (status codes only) | App Functionality | No |

"Linked = Yes" for the first four because they are stored under the anonymous account id. Apple counts an account id as identity even without an email. Profile photo: never leaves the device, so it is not collected and not declared.

**Sensitive Info is the judgment call.** Apple lists "religious or philosophical beliefs" under Sensitive Info, and the profile asks about the user's tradition. Declaring it is the honest reading; it costs nothing at review and avoids a mismatch with the policy.

---

## 4. Age rating

Answer the questionnaire honestly. Expected result: **13+**. That matches the policy's "not directed to children under 13".

- Violence (cartoon/fantasy and realistic): **Infrequent/Mild** — epic battles (Ramayana, Kurukshetra), Holika's burning, demon-slaying stories, described in text, not depicted graphically.
- Mature or suggestive themes: **Infrequent/Mild** (death, rebirth, war in the epics).
- Medical/treatment, gambling, alcohol/drugs, sexual content, horror, profanity: **None**.
- Unrestricted web access: **No**. User-generated content shared with others: **No** (nothing is visible to other users).
- AI / chatbot questions (in the 2025 questionnaire): **Yes** — the app includes an AI chat (Ask Krishna) that generates free-text responses. It is safety-filtered (Gemini safety settings, persona with crisis guidance) and rate-limited (5 messages/day).
- Contests, advertising: **No**.

---

## 5. App Review notes

Paste into App Review Information → Notes. No demo account is needed.

> Dharma requires no sign-in. On first launch an anonymous account is created silently, which only backs up learning progress.
>
> **AI feature (Ask Krishna):** a chat tab, plus a floating button in the reader, where users ask questions about what they are reading. Replies come from Google's Gemini API through our own server (the API key is never in the app). Every chat screen shows a persistent label saying the replies are AI-generated, not a real person, and not professional advice. Usage is limited to 5 messages per day.
>
> **Account deletion:** You tab → Settings (gear icon) → Account & data → "Delete account & all data". This permanently deletes the data on the device and on our server.
>
> **Notifications:** optional; requested during onboarding (and offered again from Settings and after a lesson celebration). Reminders are scheduled locally.
>
> **Narration:** the Foundations lessons include bundled audio narration (tap ▶ in any lesson).
>
> Suggested path to see the app: complete the short onboarding → Home → "Start" on Foundations Part 1 → swipe through the cards → open Ask Krishna from the floating button.

Contact: name, phone, and email of whoever answers App Review — fill these in App Store Connect; they are not shown publicly.

---

## 6. Screenshots

**Captured 2026-12-11** on the iPhone 16 Pro Max simulator (1320 × 2868, the 6.9" size; clean 9:41 status bar). Saved in `build/app-store-screenshots/` (gitignored). Upload in this order:

1. `1-foundations.png` — "A family of traditions" (Foundations Part 1)
2. `2-home-daily-chai.png` — Home: Daily Chai, continue path, upcoming festivals
3. `3-gita-verse.png` — Bhagavad Gita 2.47 (Sanskrit, transliteration, English)
4. `4-holi-festival.png` — Holi overview ("What's ahead")
5. `5-ask-krishna.png` — Ask Krishna answering "Why do we light diyas on Diwali?"
6. `6-journey.png` — the journey, Jigyasu → Shishya → Sadhaka

`optional-gods-family-map.png` is held back: Vishnu, Saraswati and Lakshmi still render as letter placeholders. Swap it in once their portraits exist.

Raw screens, no captions or device frames (allowed). Captioned marketing frames can replace these later without a new build. iPad screenshots are not needed (iPhone-only).

---

## 7. Submission checklist

- [~] B1 AI consent: **skipped by owner decision (2026-12-11)** — accepted rejection risk under 5.1.2(i); disclosure lives in the privacy policy + in-chat AI label. If rejected: add a one-tap consent card (reverted implementation in 6f8a49e).
- [ ] B2 privacy policy updated (done in `site/`) + deployed to gh-pages
- [ ] B3 support page written (`site/support.html`) + deployed to gh-pages
- [x] B4 iPad off (6f8a49e)
- [ ] Krishna persona taste-tested on `gemini-flash-lite-latest`
- [x] Build 17 uploaded 2026-12-11. Steps were: bump `CFBundleVersion` → archive (Xcode 26.1) → grep `.app` for the six `extra` keys + absence of secrets → upload
- [ ] `docs/release-checklist.md` smoke pass on the TestFlight build
- [ ] Listing fields, privacy labels, age rating, screenshots, review notes entered
- [ ] Submit with **manual release**
- [ ] Supabase project awake on submission day (free tier sleeps after ~7 idle days — the reviewer would hit a dead chat)
