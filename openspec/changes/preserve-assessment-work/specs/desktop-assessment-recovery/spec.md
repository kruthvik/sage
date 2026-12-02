# Spec Delta

## Purpose

Let desktop learners resume an unfinished multi-question assessment without mixing attempts or silently losing answers.

## ADDED Requirements

### Requirement: An unfinished assessment restores only its own draft
The desktop app SHALL keep answers and confidence local to the originating session and assessment attempt. It SHALL disclose when it cannot save a draft for recovery.

#### Scenario: Resume the same assessment repeatedly
- **GIVEN** a learner has partly answered a multi-question assessment
- **WHEN** the learner switches away and back twice, or reopens the saved session after restarting Sage
- **THEN** only one form for that pending attempt is available and it restores that attempt’s saved answers and confidence
- **AND** no submission or grading occurs as a result of resuming

#### Scenario: Open another attempt with identical questions
- **GIVEN** a different attempt has a saved draft
- **WHEN** the learner opens a new attempt with the same questions in this or another session
- **THEN** the new attempt starts blank and does not change the other draft

#### Scenario: Draft storage is unavailable
- **WHEN** Sage cannot save the learner’s draft for recovery
- **THEN** Sage tells the learner that leaving or restarting can lose the draft rather than promising recovery

### Requirement: Assessment submission remains recoverable until recorded
Sage SHALL retain a recoverable copy of an unconfirmed submission. It SHALL record no more than one submission per attempt.

#### Scenario: Submission fails before recording
- **WHEN** a submission fails before Sage records it
- **THEN** the learner sees that it was not submitted and can recover or retry the same answers

#### Scenario: Confirmation is interrupted after recording
- **GIVEN** Sage recorded an assessment submission in its originating session
- **WHEN** the learner loses the connection before seeing confirmation and then returns or retries
- **THEN** Sage recognizes the recorded submission and does not count the answers again
- **AND** work for that submission does not appear in another session

### Requirement: Only an explicit assessment action ends the attempt
Asking for help or leaving the session SHALL NOT cancel a pending assessment. An explicit assessment cancellation SHALL end the attempt without grading its draft.

#### Scenario: Ask for help without a question mark
- **GIVEN** an assessment is waiting for answers
- **WHEN** the learner sends a chat message such as “I’m confused about question 2”
- **THEN** the assessment stays available with the same answers and no assessment submission occurs

#### Scenario: Cancel and reopen the session
- **WHEN** the learner explicitly cancels an unsubmitted assessment and later reopens its session
- **THEN** Sage does not restore that attempt or record a grade for its draft
