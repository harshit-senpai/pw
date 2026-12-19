import { AppError } from "./errors";
import { buildEvidence, type Source } from "./ingest";
import type { ParseReply, ParseRequest } from "./parse-sources";

/** Runs the parser off the main thread, so reading large files never freezes the page. */
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ParseRequest>) => void) | null;
  postMessage(message: ParseReply): void;
};

scope.onmessage = ({ data }) => {
  try {
    scope.postMessage({ id: data.id, ok: true, evidence: buildEvidence(data.sources as Source[]) });
  } catch (error) {
    scope.postMessage({
      id: data.id,
      ok: false,
      message: error instanceof Error ? error.message : "Could not read these sources.",
      status: error instanceof AppError ? error.status : 500,
    });
  }
};
