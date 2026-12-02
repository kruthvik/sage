# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Sage is a desktop-first app. It uses a Svelte interface in a Tauri webview. The browser build supports development and does not define a separate product.

## Users

- Learners who need to prepare for an exam and have limited study time.
- Learners who want to understand a topic at their own pace and remember it after the lesson ends.

Both are primary use cases. Exam preparation does not replace general learning.

## Product Purpose

Sage is an AI tutor that leads a learner from a study goal to demonstrated understanding. For exam prep, success means solving unfamiliar problems in the exam’s format without help. For general learning, success also means recalling and using the material in later reviews.

## Positioning

Sage is a tutor, not a chat box that waits for the learner to direct each turn. It teaches from a plan, checks understanding, and uses independent grading and unaided tests to decide when the learner can move on. Delayed reviews distinguish immediate performance from durable learning.

## Operating Context

- The learner brings a goal and can attach notes, slides, PDFs, or past papers. Sage uses those sources for their terminology, methods, and exam format.
- The learner reads structured lessons, answers questions in the app, and uses activities and references in a side pane. The learner can resume a session or change the plan.
- Cram focuses on the exam’s tasks and difficulty. Study time guides planning but never blocks progress or cuts a lesson short.

## Capabilities and Constraints

- A plan contains ordered topics called nodes. Sage teaches the current node, checks understanding, and varies practice before the final test. The learner can revise the plan or ask to go back.
- Standard lessons and cram teach before testing. A pretest belongs only to the explicitly chosen PTASD study method.
- Sage writes the grading rubric before the learner answers. A separate grader checks the answer. Work done with hints helps learning but does not count toward mastery.
- Earlier topics return during later practice. Delayed reviews provide separate evidence of long-term mastery.
- The desktop app uses Pi for the tutor runtime and supports the learner’s Pi extensions, skills, and packages.

## Evidence on Hand

- `GUI_PROMPT.md` records the owner’s desktop requirements and feedback from earlier versions.
- `apps/sage/tutor.md` records the teaching workflow. `apps/sage/mastery.ts` defines the mastery rules.
- `outputs/` contains learning-science research. `eval/` contains internal evaluations. Neither is evidence of learner outcomes.

## Product Principles

- Teach before practice. If the learner does not understand, explain the idea another way.
- Let Sage lead the lesson. Keep the learner in control of the goal, plan, and pace.
- Use the learner’s sources and match the real task instead of substituting generic practice.
- Report what the learner did without help. Do not predict exam scores or treat a coached answer as mastery.
