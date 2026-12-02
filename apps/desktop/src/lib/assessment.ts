export type AssessmentIdentity = { sessionId: string; attemptId: string; revision: string };

export function assessmentIdentity(value: unknown): AssessmentIdentity | undefined {
  const a = value as Partial<AssessmentIdentity> | null;
  if (typeof a?.sessionId === "string" && a.sessionId && typeof a.attemptId === "string" && a.attemptId && typeof a.revision === "string" && a.revision) {
    return { sessionId: a.sessionId, attemptId: a.attemptId, revision: a.revision };
  }
}

export function readAssessment(prefill?: string) {
  try { return assessmentIdentity(JSON.parse(prefill ?? "{}")?.assessment); } catch { return undefined; }
}

const DRAFT = "sage-assessment-draft:";
const UNCONFIRMED = "sage-assessment-unconfirmed:";
export const draftKey = (a: AssessmentIdentity) => DRAFT + JSON.stringify([a.sessionId, a.attemptId, a.revision]);
const pendingKey = (a: AssessmentIdentity) => UNCONFIRMED + draftKey(a).slice(DRAFT.length);

export function rememberSubmission(a: AssessmentIdentity) {
  try { localStorage.setItem(pendingKey(a), JSON.stringify(a)); } catch { /* Only the live form can retain the draft. */ }
}

export function clearSubmission(a: AssessmentIdentity) {
  try { localStorage.removeItem(draftKey(a)); localStorage.removeItem(pendingKey(a)); } catch { /* A recorded retry is recognized by the tutor. */ }
}

export function unconfirmedSubmissions(sessionId: string): AssessmentIdentity[] {
  const found: AssessmentIdentity[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(UNCONFIRMED)) continue;
      const a = assessmentIdentity(JSON.parse(localStorage.getItem(key) ?? "null"));
      if (a?.sessionId === sessionId) found.push(a);
    }
  } catch { /* Storage may be unavailable. */ }
  return found;
}
