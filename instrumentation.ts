// Next.js calls this for every error thrown while serving a request, so server errors land in the trail.
export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("./lib/trail");
  await logError(`server ${request.method} ${request.path.split("?")[0]}`, err);
}
