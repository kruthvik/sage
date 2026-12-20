# Spec Delta

## Purpose
Keep developer preview, application updates, and the desktop tutor responsive and predictable.

## ADDED Requirements

### Requirement: Browser preview restricts tutor and file access
The browser preview SHALL accept tutor commands only from its own authorized page and serve only approved preview files.

#### Scenario: Open a preview and issue an authorized command
- **WHEN** a developer opens the local preview and submits a valid command from that preview
- **THEN** the tutor receives it and the preview can show approved files

#### Scenario: Request from outside the preview
- **WHEN** an unauthorized request attempts to send tutor commands or restart the tutor
- **THEN** the bridge refuses the request without changing tutor state

#### Scenario: Request a private profile file
- **WHEN** the requested preview file resolves outside the approved roots or is not previewable
- **THEN** the bridge refuses to serve it

### Requirement: Restart works when the tutor stops reading
The desktop shell SHALL remain responsive when tutor input backs up.

#### Scenario: Restart during a blocked send
- **WHEN** the tutor does not read a large pending message and the learner selects restart
- **THEN** the shell can replace the tutor without waiting for the blocked message to drain
- **AND** the old message is not sent to the replacement process

### Requirement: Sidebar refresh reuses unchanged titles
The desktop sidebar SHALL retain correct titles and order without rereading unchanged histories after a reply.

#### Scenario: Refresh a populated history
- **WHEN** a reply changes one session and leaves other histories unchanged
- **THEN** the sidebar refreshes the changed session and does not reread unchanged histories

### Requirement: Installer dependencies follow a committed resolution
The Windows installer SHALL stage the tutor from a committed dependency resolution.

#### Scenario: Rebuild the same release
- **WHEN** CI stages the same release again with the same build tools
- **THEN** the bundled tutor uses the same resolved package versions

#### Scenario: Start after an installer update
- **WHEN** the shipped dependency resolution changes without a manifest change
- **THEN** the app refreshes stale shipped dependencies
- **AND** it does not silently replace a deliberate local Pi update
