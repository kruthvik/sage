# Inline study widgets

Use `show_study_widget` when changing a value or viewpoint helps the learner. Give the explanation in the same reply. Use plain text instead when an interaction does not help.

The tool accepts data, not executable code. It adds a format version and an ID to the tool result. Sage saves that result with the lesson conversation. Keep the summary useful without the widget. Do not send HTML, scripts, links to remote assets, or grading keys.

## Plot

```json
{"kind":"plot","title":"Slope and intercept","summary":"Increasing the slope tilts the line. Changing the intercept moves the line vertically.","family":"linear","a":1,"b":0}
```

`linear` means `y = ax + b`; `quadratic` means `y = ax² + b`. Both coefficients must be between −10 and 10.

## Cross-section

```json
{"kind":"cross-section","title":"Slicing a sphere","summary":"A slice through the center has the largest area.","solid":"sphere","radius":2}
```

Use `sphere`, `cone`, or `cylinder`. The radius must be between 0.1 and 10. Titles can have up to 100 characters and summaries up to 450.

## Expanded view

Each widget has an **Expand** button. The expanded view opens over the chat. It uses the same controls, values, and camera as the inline widget. **Escape** or **Close** returns to the chat at the same position, with the focus on **Expand**. The state belongs to the session and the widget ID, so a re-rendered reply keeps it.

## Inline practice: order activity

The `activity` tool with the `order` template shows inline in the chat. It does not open a browser tab. The tool arguments are the same as before:

```json
{"kind":"sequence","title":"Steps of mitosis","question":"Put the stages of mitosis in order.","expected":"prophase, metaphase, anaphase, telophase","template":"order","data":{"items":["prophase","metaphase","anaphase","telophase"]}}
```

Give the items in the correct order. The learner sees a fixed shuffle. Moving items sends nothing. Only **Submit order** sends one answer, as `1. …` lines, through the usual grading. The title can have up to 100 characters, the question up to 1000, and the list 2 to 12 different items of up to 200 characters each. If the data is out of these limits, the tool returns an error and shows no widget.

**Ask for a change** sends the learner's request instead of an answer. Nothing is recorded. Call `activity` again with the change. The revision gets its own widget ID. The earlier version stays in the chat and the learner can still arrange it. If the revision is not valid, no widget replaces the earlier one.

For the same model payload (161 bytes), the saved descriptor is 173 bytes. The legacy HTML page is 2,711 bytes before the submit helper.
