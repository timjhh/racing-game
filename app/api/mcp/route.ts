import { handleMcp } from "@/lib/mcp";

export const dynamic = "force-dynamic";

// MCP server for AI agents (Streamable HTTP, JSON answers, no sessions). See lib/mcp.ts.
export const POST = (req: Request) => handleMcp(req);

export function GET() {
  return Response.json(
    { name: "Paddock Rush MCP server", transport: "streamable-http", note: "Add this URL to your MCP client. It answers POST only." },
    { status: 405, headers: { Allow: "POST" } },
  );
}
