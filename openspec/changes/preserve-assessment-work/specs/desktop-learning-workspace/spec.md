# Spec Delta

## ADDED Requirements

### Requirement: Compact pane switches preserve in-session work
At the supported minimum desktop size, the learner SHALL be able to switch between Sessions and Lesson and pages by keyboard or pointer without interrupting work in the current session.

#### Scenario: Check Sessions and return to an in-progress activity
- **GIVEN** the learner has unsubmitted input on the active activity page at 720 × 520
- **WHEN** the learner shows Sessions and returns to Lesson and pages without selecting another session
- **THEN** the same page is selected, its unsubmitted input remains, and neither a submission nor cancellation occurs
- **AND** the switch remains reachable in both directions and the hidden page does not obstruct Sessions

#### Scenario: Check Sessions with a pending assessment
- **GIVEN** the learner has a partly completed desktop assessment at 720 × 520
- **WHEN** the learner switches side panes without selecting another session
- **THEN** the assessment retains its answers and remains usable by keyboard
