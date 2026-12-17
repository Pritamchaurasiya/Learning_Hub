# LearningHub student experience · Master prompt

LearningHub के `/` और `/auth` पर बिना styling के दिख रहे पेज का कारण production build, CSS delivery, browser cache और service worker में जाँचो। पहले इसे reproduce और ठीक करो। फिर मोबाइल और desktop पर पढ़ने, sign-in करने और practice शुरू करने का अनुभव सुधारो। Keyboard, reduced motion, धीमे नेटवर्क और पुराने browser session में भी जाँचो। Login, saved progress और API की सुरक्षा बनाए रखो। CI में ऐसी जाँच जोड़ो जो styling टूटने पर release रोक सके। सफल deployment के बाद live site पर परिणाम verify करो और बची हुई सीमाएँ साफ़ बताओ।

## Acceptance checks

- Test direct links, fresh loads and return visits on compact phones, tablets and desktops. Keep the primary action visible and support keyboard navigation and reduced motion.
- Serve a valid stylesheet, a network error and HTML with HTTP 200 at the same CSS URL. Check the computed layout in the built app. Recovery must avoid a forced reload, preserve form values and add no recovery download on a healthy visit.
- Let a guest start a real practice set. Select a published lesson, sign in or create an account and return to that lesson. Verify the next test opens. Handle unavailable lessons and a slow API with useful alternatives.
- Keep personal progress and bookmarks protected. Query only published public metadata and avoid duplicate database reads. Exercise the complete path with isolated test data.
- Run type checks, browser tests, API contracts and CI. Compare the public HTML, CSS and JS with the tested release. Confirm JSON health with a healthy database. Separate observed results from possible causes and unverified features.
