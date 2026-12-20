# Spec Delta

## Purpose
Make a generated activity submission answer only the question shown by that activity.

## ADDED Requirements

### Requirement: Activity pages answer their own prompts
Sage SHALL accept a page submission only for its corresponding pending activity.

#### Scenario: Submit from an older activity tab
- **GIVEN** a second activity waits for an answer
- **WHEN** the learner submits from the first activity tab
- **THEN** the second activity is unchanged and no grade is recorded

#### Scenario: Submit from the pending activity tab
- **WHEN** the learner submits from the matching activity tab
- **THEN** the answer reaches only that activity's pending prompt
