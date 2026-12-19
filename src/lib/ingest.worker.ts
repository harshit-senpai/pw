import { AppError } from "./errors";
import { buildEvidence } from "./ingest";
import { isParseRequest, type ParseReply } from "./parse-protocol";

/** Runs the parser off the main thread, so reading large files never freezes the page. */
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage(message: ParseReply): void;
};

scope.onmessage = ({ data }) => {
  if (!isParseRequest(data)) {
    const id = typeof (data as { id?: unknown } | null)?.id === "number" ? (data as { id: number }).id : -1;
    scope.postMessage({ id, ok: false, message: "Invalid parse request.", status: 400 });
    return;
  }
  try {
    scope.postMessage({ id: data.id, ok: true, evidence: buildEvidence(data.sources) });
  } catch (error) {
    scope.postMessage({
      id: data.id,
      ok: false,
      message: error instanceof AppError ? error.message : "Could not read these sources.",
      status: error instanceof AppError ? error.status : 500,
    });
  }
};
