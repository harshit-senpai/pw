import { SAMPLE_SOURCES } from "@/lib/sample";

/** Fictional demo data so the app can be tried without uploading anything personal. */
export function GET() {
  return Response.json({ sources: SAMPLE_SOURCES });
}
