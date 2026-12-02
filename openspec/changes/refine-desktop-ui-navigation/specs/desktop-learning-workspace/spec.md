# Spec Delta

## MODIFIED Requirements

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
- **AND** keyboard focus returns to the invoking workspace control if it is still visible, or to a usable workspace control otherwise

## ADDED Requirements

### Requirement: Desktop task controls communicate state
The desktop app SHALL provide identifiable, keyboard-reachable controls and distinguish selected, disabled, busy, and error states where applicable. Status SHALL not rely on color alone.

#### Scenario: Use the desktop tools in a compact window
- **WHEN** the learner uses the embedded pages, extension hub, whiteboard, read-aloud controls, dialogs, or title bar at the supported minimum size
- **THEN** the controls needed to complete or exit each task remain available without widening the window
- **AND** controls have accessible names and visible focus; disabled actions give a reason when the learner can take action to resolve it

### Requirement: Resource generation choices and outcomes are clear
The Lesson pane SHALL distinguish resource type, options, and whether the tutor or a helper will act. It SHALL identify progress, results, and failures.

#### Scenario: Configure and generate a resource
- **WHEN** the learner configures a resource in a compact Lesson pane and starts generation
- **THEN** the selected values and any unavailable options are clear and the main action remains reachable
- **AND** the result identifies where it was created or offers an existing recovery action if generation fails
- **AND** the interface retains existing generator defaults and does not submit a second request during navigation or resize
