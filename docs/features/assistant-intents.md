# Role assistant: understanding questions however they are asked

**Problem.** The offline copilot matched keywords. "Which parcel is gonna miss its slot" or "gaadi V-03 theek hai kya"
fell through to a generic answer, and role answers ignored the question.

**How it works.**
- With Claude credentials the copilot still uses the Claude tool runner ([copilot.md](copilot.md)). Without them, or if
  Claude is unreachable, the **intent engine** (`backend/app/ai/intents.py`) answers.
- 28 intents (most at-risk delivery, why late, ETA, what to do, what-if, late count, causes, hub performance, vehicle
  health, service list, battery, free EVs, chargers, flooding, weather and air, loading bays, driver safety, next stop,
  customer delivery, pipeline status, data quality, tamper evidence, automation, risk formula, partners, help, greetings),
  each with paraphrases including Hinglish.
- A question is scored against every intent with: **semantic** similarity (bge-small-en-v1.5 via fastembed, the model
  the playbook RAG already uses), **lexical** overlap after synonym folding (`gaadi`, `truck`, `lorry` → vehicle;
  `behind`, `overdue` → late), **fuzzy** typo tolerance (difflib), entity boosts (trip, delivery, vehicle IDs, minutes)
  and cue patterns ("any way to…", "blow its deadline").
- Below a confidence floor it does not guess: it says so and offers the three closest questions.
- Every answer is computed from live state and returns the understood intent, a confidence, a deep link to the right app
  and follow-up questions.

**UI.** Grouped loaded questions per role, rich answers (bold, bullets, code), an "understood" chip with a confidence
bar, **Open Dispatch / Fleet / …** links, tappable follow-ups, typing indicator, voice in and out, per-role history for
the session. Available on every app, including the hub and the stream pages.

**Accuracy.** `tests/test_intents.py` checks 15 unseen paraphrases (typos, slang, Hinglish) and the nonsense floor;
the live check during the build scored 25 of 25.

**Limits.** English and Hinglish only. The engine answers known intents; open-ended analysis needs Claude.
