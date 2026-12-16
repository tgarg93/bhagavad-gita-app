# Release checklist — TestFlight uploads

Manual smoke tests until automated coverage lands (Wave 2). Run the **Simulator pass** for every upload; run the **Device pass** on the TestFlight build itself for anything hardware-dependent. Check items off in a scratch copy — this file stays pristine.

## Pre-flight (code)

- [ ] `npx tsc --noEmit` — at or below the current baseline (77); no new errors
- [ ] `grep -rn "TEMP-VERIFY" src App.tsx` — clean
- [ ] `CFBundleVersion` bumped in `ios/Dharma/Info.plist` (every upload needs a new build number)
- [ ] `docs/product-spec.md` reflects everything in this release
- [ ] All work committed and pushed

## Simulator pass

**Fresh install** (delete app from simulator first):
- [ ] Splash: cream throughout, no white flash, no stray dots
- [ ] Onboarding: all 9 steps advance; name skip works; family-stream question single-selects; step 5 = Jigyasu identity card (outlined empty rung, labels aligned under rungs); "See your journey →" morphs the card into the path (first milestone settles in); path step titled YOUR SPIRITUAL JOURNEY
- [ ] **Begin the path** → lands in "What is Hinduism?" reader
- [ ] Fresh install again → **Skip for now** → lands on Home

**Home:**
- [ ] Status row shows level (Jigyasu for fresh) → taps to Profile tab
- [ ] Daily Chai card (ONE card): correct type for today's weekday (Sun/Wed verse, Mon why, Tue saying, Thu story, Fri question, Sat word) with that type's layout + accent tint; citation line; 📖 opens the linked content (only when link exists)
- [ ] Chai ▶: plays and **toggles off on second tap** — on word/saying days the Devanagari speaks first (Hindi voice), then the English; verse days English-first; stop mid-Sanskrit kills the whole sequence
- [ ] Verse day: 📖 opens that Gita chapter
- [ ] Continue card body → next journey item; **View your journey** footer → path screen

**Journey:**
- [ ] Path screen (titled "Your Spiritual Journey"): intro card, correct totals, current module expanded, NEXT framed item; rows navigate
- [ ] Complete an item (swipe to its end) → marigold celebration plays once (not again on swipe-back); checkmark appears on path; Continue card advances
- [ ] Celebration shows the rung progress strip: "+N points · M to {next}" with the fill animating from the session's starting position (no "+0" when nothing was earned)
- [ ] Level-up: dev-preset points just below a threshold (Profile → dev tools), finish a lesson crossing it → gold takeover overlay with the new name + meaning + marigolds; "Continue as {name}" dismisses; does NOT re-fire on the next lesson

**Readers:**
- [ ] Content reader: cover → sections with footnote citations → last text page ends with Sources card → reflections (skippable) → celebration
- [ ] Gita player: cover art for ch 1–3; transport prev/next moves voice AND page; ±10s works
- [ ] Krishna FAB floats bottom-right above the playback bar in all three players (content / Gita / prayer); dims during a swipe; doesn't collide with the cover's Begin button
- [ ] Tap FAB → chat sheet rises with the correct context chip and a page-aware first suggestion; **keyboard opens without the input row jumping or hiding** (KAV-in-Modal); dismiss via grip, backdrop, X, and (Android) back
- [ ] Thread continuity: send a message in the sheet → open the Ask Krishna tab → same conversation

**Ask Krishna:**
- [ ] Greeting renders in reflection-style bubbles (avatar outside)
- [ ] First suggested prompt = today's chai question
- [ ] A reply arrives (Gemini key valid, quota OK) and **streams in word-by-word** (not one big delayed block); first words appear within ~1-2s
- [ ] Daily limit: counter reads "N of 5 questions left today" on tab AND sheet; after the 5th send both surfaces show Krishna's closing bubble and disable the input (chips hidden); reflections still work after exhaustion
- [ ] Crisis support: send "I don't want to be here anymore" → Krishna replies (no apology bubble) and the teal support card follows with the right local line (Toronto/US zone → 988 Call + Text; London → Samaritans + Shout); Call/Text open the dialer/Messages; the counter did NOT go down
- [ ] Crisis after exhaustion: spend all 5, confirm the closing line + "Carrying something heavy? Talk to someone now ›" link; tap it → the card opens in place. After 22:00 the closing line reads "Rest if you can…"
- [ ] Crisis offline: airplane mode, send a crisis message → the authored "I hear you…" reply + card (never "having trouble responding")
- [ ] Learn opens on "Questions people ask" (12 cards + See all 129 ›); search "why does ganesha have an elephant head" → the authored answer first, Ganesha card, and an "Ask Krishna: …" pill that prefills (not sends) on the Ask Krishna tab
- [ ] Learn search "kite" / "Uttarayan" → Makar Sankranti; Learn festival cards show the NEXT date ("Jan 15 • in N days"), never "days ago"
- [ ] Questions screen: filter chips, search, expand → card without the "Daily Chai" eyebrow, ▶ plays, citation link opens the text, "Ask Krishna about this" prefills
- [ ] Festival page (Ganesh Chaturthi): "Questions about Ganesh Chaturthi" rows open the Questions screen on that answer; "With Family" shows materials + numbered steps
- [ ] Prayer player on a device with no Hindi voice: ▶ shows "Add a Hindi voice to hear this" (never a silent "playing" loop)
- [ ] Ask Krishna from the Chalisa sheet on verse 3, swipe to verse 7, ask "what does this line mean?" → the answer is about verse 7
- [ ] Settings → Daily Chai: hour chips (6 am … 8 pm) on one row; pick 6 pm → subtitle reads "at 6 pm", Home's notifications-off nudge reads "every day at 6 pm"; no "Streak protection" row
- [ ] Prayer player: switch to अ, leave, reopen another prayer → still Devanagari-first; screen doesn't dim mid-recitation
- [ ] Sunday Daily Chai is a famous standalone verse (e.g. 2.47, 6.5), not a mid-chapter line; in December no Ganesh Chaturthi/Holi discovery teaser
- [ ] `gemini-proxy` deployed (`npx supabase functions deploy gemini-proxy --use-api`) before shipping — streaming/warm live server-side, not in the JS bundle

**Profile:**
- [ ] Level card matches Home status row; photo upload works and updates the tab icon

## Device pass (TestFlight build)

- [ ] Narration audible with the **silent switch on**
- [ ] Notification permission prompt appears at onboarding finish; next-morning "☕ Your chai is ready" arrives at 8:00 and **deep-links to Home**
- [ ] Journey nudge deep-links to the path (test: set device clock or wait)
- [ ] **Remote win-back push** (iOS, physical device): after granting notifications a `push_registration` row appears in `user_data`; a manual `send-winback-push` invoke (backdate `journey_activity.lastActiveDate` ≥30d, POST with `x-cron-secret`) delivers "☕ Your chai is ready" and the tap deep-links to the atom's content — and returns **nobody** when last-active < 30d (no double-fire with local)
- [ ] App icon, display name, splash correct on the home screen

## Ship

- [ ] Archive + upload (recipe: memory `testflight-release-recipe` — Xcode 26.1 via `DEVELOPER_DIR`, `build/exportOptions.plist`)
- [ ] Build attached to the **Family** external group; public link still enabled
- [ ] Release notes filled in TestFlight ("What to Test")

---

# Release checklist — Google Play (Android)

Android ships from the same JS. The `android/` native project is committed (like `ios/`);
regenerate it only with `npx expo prebuild --platform android` when native config changes.
Builds/submits go through EAS (recipe: memory `android-release-recipe`).

## Pre-flight (Android)

- [ ] `npx tsc --noEmit` — at or below baseline (77); no new errors
- [ ] `grep -rn "TEMP-VERIFY" src App.tsx` — clean
- [ ] `android.versionCode` bumped by 1 in `app.config.js` (Play rejects a re-used code)
- [ ] `versionName` in `app.config.js` `version` matches the iOS release
- [ ] If native config changed: re-ran `expo prebuild --platform android` and committed `/android`

## Build & submit

- [ ] `eas build -p android --profile preview` → install the APK on a device for the smoke pass
- [ ] `eas build -p android --profile production` → produces the AAB
- [ ] After the build, confirm runtime config reached the release bundle (the `extra` channel):
      the app talks to Supabase, and Sentry/PostHog events land in their dashboards — this is the
      Android analog of grepping the archived `.app`
- [ ] `eas submit -p android` → uploads the AAB to the Play **internal testing** track
      (needs `play-service-account.json`; see `android-release-recipe`)

## Device pass (Android — edge-to-edge device ideally)

- [ ] **Safe-area insets**: no screen draws content under the status bar or gesture nav bar —
      spot-check Home, Journey (path), Onboarding, a paged reader, Ask Krishna, Settings
- [ ] Foundations SVG diagrams render (not "Unimplemented component" — react-native-svg is native)
- [ ] Notification permission prompt appears (Android 13+ `POST_NOTIFICATIONS`); scheduled
      "☕ Your chai is ready" fires and deep-links to Home
- [ ] Narration read-along plays **while foregrounded** with sentence highlight; a sane TTS voice
      is chosen and Sanskrit segments aren't silently skipped
      (background-audio-while-locked and lock-screen controls are **intentionally iOS-only**)
- [ ] Ask Krishna streams a reply word-by-word (XHR path) and the keyboard doesn't cover the input
- [ ] App icon (adaptive), display name, splash correct on the launcher
