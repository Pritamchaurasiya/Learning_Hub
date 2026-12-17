# LearningHub · Reliable Tests A+ sessions

छात्र का सबसे ज़रूरी काम सुरक्षित रखो। Tests A+ में धीमे इंटरनेट, refresh, दो tabs और दोबारा login के दौरान जाँचो कि हर जवाब सही test में बचता है, timer भरोसेमंद है और submit से एक ही score बनता है। My Library, Dashboard और revision में वही progress दिखनी चाहिए। पहले समस्या दोहराओ, फिर backend, database और मोबाइल UI में ज़रूरी बदलाव करो। पहले और बाद के माप लो, regression tests जोड़ो और CI पास होने पर deploy करके live जाँचो। जिन स्थितियों की पुष्टि नहीं हुई, उन्हें साफ़ बताओ।

## Engineering brief

Work from the current GitHub main branch. Reproduce failures with synthetic learners on isolated PostgreSQL. Preserve the existing Cloudflare Pages, Render and Neon deployment. Keep compatible clients working through a rolling deploy. Avoid paid dependencies and preserve student records.

1. Trace the full session from a direct link and from the library. Count requests. Load questions once, keep scoring keys private and use the server clock for timed tests.
2. Separate resuming a specific attempt from starting a fresh one. Scope every operation to the signed-in learner, test and attempt. A stale tab must never spend another attempt on refresh.
3. Serialize saves and final grading. Compare the last acknowledged revision before changing answers. Merge independent edits, preserve explicit clears and let the learner choose when two versions of one answer disagree. Never acknowledge a partial save as complete.
4. Keep queued edits through reconnection. Make save state and next actions legible on narrow screens, with keyboard navigation and readable labels. Avoid unnecessary animation and prevent repeated submit events.
5. Test simultaneous writes, lost acknowledgements, re-login, clock expiry, duplicate submission and replay. Verify the history, study recommendations and revision queue against the same committed result.
6. Run builds, tests, an isolated migration rehearsal and real browser checks. Compare measured behavior with the baseline. Review the exact commit, wait for CI and confirm the release on each service. Keep private data out of diagnostics. Roll back the application first if needed and retain the additive database fields.

## Adaptive assessments

Use only graded answers to estimate ability. Keep a separate count of correct answers and a normalized score. Preserve the measured uncertainty with the result. If the result request fails, offer a retry. Never reconstruct a list of right and wrong answers from an estimate. Exercise the complete assessment on an isolated test bank and check the score again after reloading the page.
