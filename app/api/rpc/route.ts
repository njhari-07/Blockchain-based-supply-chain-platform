export const runtime = "nodejs";

const readMethods = new Set([
  "eth_chainId",
  "eth_blockNumber",
  "eth_getBalance",
  "eth_getLogs",
  "eth_call",
  "eth_getBlockByNumber",
  "eth_getTransactionReceipt",
]);

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !readMethods.has(body.method)) {
    return Response.json({
      jsonrpc: "2.0",
      id: body?.id ?? null,
      error: {
        code: -32601,
        message: "Only read operations are available here.",
      },
    });
  }
  try {
    const upstream = await fetch(
      process.env.TRACE_RPC_URL ?? "http://127.0.0.1:8545",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          method: body.method,
          params: body.params,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!upstream.ok) throw new Error("Node returned an error.");
    return Response.json(await upstream.json());
  } catch {
    return Response.json({
      jsonrpc: "2.0",
      id: body.id,
      error: { code: -32000, message: "TraceLedger node is unavailable." },
    });
  }
}
