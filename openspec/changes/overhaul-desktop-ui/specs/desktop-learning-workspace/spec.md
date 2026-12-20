# Spec Delta

## ADDED Requirements

### Requirement: Existing desktop workflows remain accessible
The desktop workspace SHALL retain access to existing study and navigation workflows across normal and compact supported window sizes.

#### Scenario: Navigate the study workspace
- **WHEN** a learner uses sessions, the lesson plan, sources, resources, or the in-app browser
- **THEN** the learner can reach the existing actions and return to the active study session
- **AND** resource creation chats and lesson controls retain their existing behavior

### Requirement: Presentation changes preserve work and preferences
The workspace SHALL preserve learner work and saved preferences when the learner navigates between existing surfaces or changes presentation settings.

#### Scenario: Return to a partially completed activity
- **WHEN** the learner switches surfaces or themes during a draft, open question, or resource creation chat
- **THEN** the learner can return to the same work without an unintended submission or loss of input
- **AND** saved theme choices and privacy preferences remain unchanged unless the learner changes them

### Requirement: Interface states are understandable and operable
The workspace SHALL communicate relevant loading, empty, error, selected, and disabled states without relying on color alone. Interactive controls SHALL remain usable by keyboard and provide visible focus.

#### Scenario: Recover from an error
- **WHEN** an existing desktop operation fails and recovery is available
- **THEN** the learner can identify the failure and reach the existing recovery action by keyboard or pointer

#### Scenario: Use a compact workspace
- **WHEN** the learner navigates at a supported minimum window size
- **THEN** controls and content remain reachable without horizontal scrolling of the full workspace
- **AND** selected and focused controls are distinguishable without color alone

### Requirement: Desktop visual language stays consistent
The workspace SHALL present a coherent visual hierarchy consistent with the Sage desktop design system while retaining supported light, dark, and custom themes.

#### Scenario: Change a supported theme
- **WHEN** the learner selects a supported theme
- **THEN** the workspace uses that theme consistently across its existing surfaces
- **AND** text, controls, and status indicators remain legible and identifiable
