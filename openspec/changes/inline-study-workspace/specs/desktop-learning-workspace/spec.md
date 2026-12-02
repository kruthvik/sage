# Spec Delta

## MODIFIED Requirements

### Requirement: The next question action is distinct
The workspace SHALL distinguish the current question action from the general message composer and from secondary actions.

#### Scenario: Read before opening a held question
- **WHEN** Sage finishes teaching and the existing question is waiting behind Start
- **THEN** the lesson stays available for reading and Start is identifiable as the next question action
- **AND** the question remains held until the learner opens it

#### Scenario: Submit an answer
- **WHEN** the learner uses the existing answer control to submit an opened question
- **THEN** the answer follows the existing submission path, including existing support for scratch work and attachments
- **AND** the interface presents feedback only when the current workflow makes it available

#### Scenario: Answer a single question at compact width
- **WHEN** the learner opens a single study question at 720 × 520
- **THEN** the question and its answer action are reachable by keyboard and pointer, distinct from sending a chat message

## ADDED Requirements

### Requirement: Question sets make progress and review clear
Question sets SHALL expose one focused item at a time and allow out-of-order navigation and review before final submission.

#### Scenario: Review an incomplete set
- **GIVEN** a question set has answered, partially answered, and unanswered items
- **WHEN** the learner navigates between items or reviews the set before submitting
- **THEN** the navigator and review identify each state without relying on color alone
- **AND** the learner can return to an item and edit it without submitting or receiving premature grading feedback

#### Scenario: Return to a pending set after changing sessions
- **GIVEN** two sessions have different drafts with the same question text
- **WHEN** the learner asks for help in one session, switches sessions, and returns to the pending attempt
- **THEN** the form shows only that attempt’s answers and confidence and permits the learner to continue or review before submitting
- **AND** the general message composer and question navigation do not submit or cancel the assessment
