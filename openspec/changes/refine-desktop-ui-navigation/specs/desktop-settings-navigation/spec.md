# Spec Delta

## Purpose

Help learners find desktop settings by name or purpose without reading every section or losing their place in a lesson.

## ADDED Requirements

### Requirement: Settings search is in the main content
Settings SHALL place the labeled Search settings field directly below its title and before section content, separate from provider and package search.

#### Scenario: Open Settings at standard or compact size
- **WHEN** the learner opens Settings at a supported window size
- **THEN** the title and search appear in the main content, not in the section navigation
- **AND** the search and section navigation are reachable by keyboard and pointer without widening the window

### Requirement: Search filters by setting purpose
Settings SHALL filter available sections using case-insensitive matches for all query words against stable labels, control descriptions, and supported synonyms. Search SHALL not use account data, file paths, draft values, or logs.

#### Scenario: Find settings while services are loading
- **WHEN** the learner searches for a setting, such as “keyboard shortcuts,” “usage reporting,” or “grader model”
- **THEN** the matching sections and their navigation entries remain available in the usual order
- **AND** loading account or model data does not change which sections match the same query

#### Scenario: No sections match
- **WHEN** none of the sections match the query
- **THEN** Settings shows and announces a no-results message near Search settings and provides a clear action
- **AND** clearing restores all sections without changing a setting or moving focus away from search

### Requirement: Search and section navigation support keyboard use
Settings SHALL provide a visible current-section indication and support keyboard navigation without submitting or stopping an active lesson.

#### Scenario: Go to the first match
- **WHEN** the learner presses Enter in Search settings and a section matches
- **THEN** focus moves to the first matching section heading and the heading is visible
- **AND** hidden sections are absent from the tab order and the current-section indicator refers only to a visible section

#### Scenario: Clear search with Escape
- **WHEN** the learner presses Escape in Search settings with a nonempty query
- **THEN** the query clears and focus stays in Search settings
- **AND** the key does not stop the tutor or trigger workspace navigation
