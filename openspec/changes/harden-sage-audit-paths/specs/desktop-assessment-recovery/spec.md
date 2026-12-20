# Spec Delta

## Purpose
Recover accepted assessment work without asking a learner to enter the same answers again.

## ADDED Requirements

### Requirement: Accepted assessments recover missing grades
Sage SHALL recover a missing assessment result from saved answers and original questions in the originating lesson.

#### Scenario: Stop after receipt and before grade save
- **GIVEN** Sage saved the submission and stopped before it saved the result
- **WHEN** the learner reopens the originating session
- **THEN** Sage uses the original questions and saved answers without changing the answers or showing a new form
- **AND** no other session receives the grade

#### Scenario: Reopen after a successful grade save
- **WHEN** the learner reopens the same assessment twice after the result was saved
- **THEN** it adds no grade, attempt, or mastery credit a second time

#### Scenario: Two recovery requests overlap
- **WHEN** two recovery requests target the same accepted attempt
- **THEN** at most one result counts toward the lesson

#### Scenario: Original questions are unavailable
- **WHEN** Sage cannot match the receipt to its original questions and lesson
- **THEN** Sage keeps the submission, reports the problem, and records no grade

### Requirement: Invalid test forms do not count
Assessments SHALL reject invalid machine-scored answer keys before they ask for learner input.

#### Scenario: Invalid test-out keys
- **WHEN** a tutor supplies an out-of-range key, a repeated key, or duplicate option labels
- **THEN** Sage returns a correction request without showing a form or changing mastery
