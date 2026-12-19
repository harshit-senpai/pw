import { computeCoverage } from "@/lib/evidence";
import { buildEvidence, EvidenceTooLargeError } from "@/lib/ingest";
import { HttpError, readJson, route } from "@/lib/http";
import { IngestRequest } from "@/lib/schemas";

/** Parses raw sources into numbered evidence items. Deterministic; no AI call. */
export const POST = route("ingest", 30, async (request) => {
  const { sources } = await readJson(request, IngestRequest);
  try {
    const evidence = buildEvidence(sources);
    if (evidence.length === 0) {
      throw new HttpError("No readable entries were found. Try a CSV with a header row, an .ics file, or dated notes.", 422);
    }
    return Response.json({ evidence, coverage: computeCoverage(evidence) });
  } catch (error) {
    if (error instanceof EvidenceTooLargeError) throw new HttpError(error.message, 413);
    throw error;
  }
});
