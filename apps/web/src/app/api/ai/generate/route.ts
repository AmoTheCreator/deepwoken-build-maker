import { NextRequest } from "next/server";
import {
  AgentProgressEvent,
  BuildInput,
  FilterConstraints,
  filterConstraintsSchema,
} from "@deepwoken/shared";
import { runBuildAgent } from "@/lib/ai/buildAgent";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const prompt = typeof body.prompt === "string" && body.prompt.trim()
    ? body.prompt.trim()
    : "Optimize this Deepwoken build for current meta";

  const parsedConstraints = filterConstraintsSchema.safeParse(body.constraints ?? {});
  const constraints: Partial<FilterConstraints> = parsedConstraints.success
    ? (parsedConstraints.data as Partial<FilterConstraints>)
    : {};
  const lockedCustomBuild = body.lockedCustomBuild as Partial<BuildInput> | undefined;

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: AgentProgressEvent) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      try {
        await runBuildAgent({
          prompt,
          constraints,
          lockedCustomBuild,
          onProgress: send,
        });
      } catch (err) {
        send({
          type: "error",
          step: "Generation Failed",
          detail: err instanceof Error ? err.message : "Unexpected error generating build",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
