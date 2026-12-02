import { clearSubmission, draftKey, rememberSubmission, type AssessmentIdentity } from "./assessment.ts";

type SendState = "sending" | "uncertain" | "retry";
type Transport = {
  send: (id: string, value: string) => Promise<void>;
  check: (assessment: AssessmentIdentity) => Promise<void>;
};

class AssessmentDelivery {
  states = $state<Record<string, SendState>>({});
  private transport?: Transport;
  connect(transport: Transport) { this.transport = transport; }

  async check(a: AssessmentIdentity) { await this.transport?.check(a); }

  async submit(id: string, a: AssessmentIdentity, value: string) {
    const key = draftKey(a);
    if (this.states[key] === "sending" || this.states[key] === "uncertain" || !this.transport) return;
    this.states[key] = "sending";
    rememberSubmission(a);
    try { await this.transport.send(id, value); }
    catch { await this.awaitConfirmation(a); return; }
    if (this.states[key] === "sending") setTimeout(() => void this.awaitConfirmation(a), 2000);
  }

  private async awaitConfirmation(a: AssessmentIdentity) {
    const key = draftKey(a);
    if (this.states[key] !== "sending") return;
    this.states[key] = "uncertain";
    await this.check(a);
  }

  retry(a: AssessmentIdentity) { this.states[draftKey(a)] = "retry"; }
  recorded(a: AssessmentIdentity) { clearSubmission(a); delete this.states[draftKey(a)]; }
}

export const assessmentDelivery = new AssessmentDelivery();
