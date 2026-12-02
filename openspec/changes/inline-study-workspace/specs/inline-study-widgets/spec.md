# Spec Delta

## Purpose

Let learners explore interactive explanations and create activities without leaving the lesson conversation.

## ADDED Requirements

### Requirement: Interactive explanations appear beside the teaching
Sage SHALL support inline 2D plots with adjustable inputs and inline 3D demonstrations of a solid and its cross-sections. Each demo SHALL have keyboard controls and a text alternative.

#### Scenario: Explore a relationship without another tutor request
- **WHEN** the learner changes a plot input or rotates and slices a 3D solid
- **THEN** the visual and its relevant values update locally without sending a message or requesting a new tutor response

#### Scenario: A visual cannot render
- **WHEN** the requested widget is unsupported, invalid, or unavailable on the device
- **THEN** the lesson remains readable and Sage displays an explanation or a static alternative rather than an empty surface

### Requirement: Expanded previews preserve widget state
Sage SHALL expand a widget over the current conversation without opening a separate window or thread.

#### Scenario: Expand and close a configured demo
- **GIVEN** the learner has changed a widget’s controls
- **WHEN** the learner expands it and then closes the preview
- **THEN** the controls and view are unchanged, the lesson returns to its previous position, and keyboard focus returns to the widget control

### Requirement: Activity Studio works in the current lesson
The learner SHALL be able to create, preview, revise, and use a supported activity in the current lesson conversation.

#### Scenario: Revise an activity
- **WHEN** the learner creates an activity in Studio and requests a revision
- **THEN** Sage displays the activity and its revision in the same lesson conversation without opening a new browser tab or session
- **AND** a failed revision leaves the previous usable activity available

#### Scenario: Practice with an inline activity
- **WHEN** the learner uses a supported activity as practice
- **THEN** the activity is usable within chat and only an explicit submission sends a response for grading when the lesson calls for it
