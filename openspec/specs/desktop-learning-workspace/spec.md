# desktop-learning-workspace Specification

## Purpose

Make the existing Sage desktop workspace easier to navigate, read, and use during a lesson without changing the study workflow.

## Requirements

### Requirement: Session context is identifiable
The workspace SHALL distinguish the active session from other sessions through more than color alone.

#### Scenario: Resume an existing session
- **WHEN** the learner opens a saved session from a populated session list
- **THEN** the sidebar identifies the active session visually and to assistive technology
- **AND** the existing new-session, Learn, Cram, and back and forward actions retain their behavior

### Requirement: Current lesson progress is identifiable
The Lesson pane SHALL distinguish the current topic from completed and upcoming topics without requiring the learner to interpret color.

#### Scenario: Examine an in-progress plan
- **WHEN** the learner opens Lesson during an active Learn or Cram session
- **THEN** the pane identifies the current topic and presents any outstanding requirements reported for that topic
- **AND** the pane does not reinterpret mastery, reviews, or plan order

### Requirement: Lesson content remains readable
The workspace SHALL keep lesson content readable without horizontal scrolling of the full workspace at supported desktop sizes.

#### Scenario: Read a long lesson at the supported minimum size
- **WHEN** the learner reads a lesson with headings, math, a wide table, and a code block at the supported minimum window size
- **THEN** the surrounding prose reflows within the reading pane
- **AND** wide content can be inspected in its own region without hiding the composer or the current question action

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

### Requirement: Pane controls stay reachable
The workspace SHALL keep existing pane controls reachable by keyboard and pointer and show visible keyboard focus.

#### Scenario: Access sessions in a compact window
- **WHEN** the learner opens the Lesson and pages pane at the supported minimum size
- **THEN** chat and the Lesson and pages pane take priority over the session sidebar
- **AND** the learner can switch to the session sidebar and back using the existing pane control without widening the window

#### Scenario: Switch among crowded page tabs
- **WHEN** the Lesson pane contains multiple page tabs with long titles and the workspace is at the supported minimum size
- **THEN** Lesson, every open tab, and the applicable tab controls remain reachable without widening the window
- **AND** the interface identifies the selected tab without relying on color alone

#### Scenario: Resume after visiting Settings
- **WHEN** the learner opens Settings and then returns to an in-progress lesson
- **THEN** existing draft, pending question, and open page state remain as before
- **AND** no navigation or submission occurs as a side effect of the presentation changes
