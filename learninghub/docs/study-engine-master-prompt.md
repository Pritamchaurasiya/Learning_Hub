# LearningHub · Student progress and revision

LearningHub में छात्र के लिए सबसे ज़रूरी काम पहचानो। उसे अपना अगला lesson या test जल्दी मिले, अधूरी practice वहीं से खुले और गलत सवालों की सही समय पर दोबारा तैयारी हो। पहले मौजूदा code, database queries और live व्यवहार जाँचो। फिर सबसे असरदार सुधार लागू करो। हर सुझाव का कारण दिखाओ, निजी डेटा अलग रखो और धीमे नेटवर्क, मोबाइल, keyboard व दोबारा login की जाँच करो। Performance को मापो। CI पास होने पर deploy करो और live नतीजे व बची सीमाएँ साफ़ बताओ।

## Acceptance checks

- Use actual completion, score percentages and saved progress. Scope the student's plan to the selected study path. Give the student a clear reason for the next action.
- Keep the dashboard response bounded as history grows. Compare payload sizes and warm latency on the same generated dataset.
- Resuming should preserve saved answers. Review must preserve original grades, exclude unanswered questions and active tests, and prevent duplicate advances from multiple tabs.
- Test focus changes, keyboard input, narrow screens, empty states, failed requests and account isolation against disposable PostgreSQL. Run migrations and check for schema drift there before deploying.
- Confirm the deployed commit, API health, current schema and public pages. Report skipped checks and distinguish local student flows from live checks.
