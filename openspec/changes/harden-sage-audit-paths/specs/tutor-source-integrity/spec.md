# Spec Delta

## Purpose
Keep attached and imported study content complete and associated with the correct course.

## ADDED Requirements

### Requirement: Source guides remain with their source
Sage SHALL store and display each guide only for the source that produced it.

#### Scenario: Course changes while a guide is generated
- **GIVEN** two independent courses each contain a file named notes.md
- **WHEN** the learner switches courses before the first guide finishes
- **THEN** the completed guide belongs only to the first course

### Requirement: Attachment names do not cause data loss
Sage SHALL preserve each attached file unless the learner explicitly chooses to replace it.

#### Scenario: Attach distinct files with the same name
- **WHEN** the learner attaches two different files named notes.pdf
- **THEN** both remain available with the correct previews and guides

### Requirement: Legacy import preserves long lines
The legacy source importer SHALL retain the full text of a line that exceeds one excerpt.

#### Scenario: Import a long paragraph
- **WHEN** a learner imports a single paragraph longer than 1,800 characters
- **THEN** the excerpts preserve the paragraph through its last word and retain its source location
