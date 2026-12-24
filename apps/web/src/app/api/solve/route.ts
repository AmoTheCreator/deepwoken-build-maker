import { NextRequest, NextResponse } from "next/server";
import {
  BuildInput,
  FilterConstraints,
  buildInputSchema,
  filterConstraintsSchema,
} from "@deepwoken/shared";
import { getGameDb } from "@/lib/deepwoken/db";
import { solveBuild } from "@/lib/deepwoken/solver";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsedBuild = buildInputSchema.safeParse(body.build ?? body);
    if (!parsedBuild.success) {
      return NextResponse.json(
        { error: "Invalid build payload", details: parsedBuild.error.flatten() },
        { status: 400 }
      );
    }

    let constraints: FilterConstraints | undefined;
    if (body.constraints) {
      const parsedConstraints = filterConstraintsSchema.safeParse(body.constraints);
      if (parsedConstraints.success) {
        constraints = parsedConstraints.data as FilterConstraints;
      }
    }

    const db = getGameDb();
    const result = solveBuild(parsedBuild.data as BuildInput, db, constraints);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to solve build" },
      { status: 500 }
    );
  }
}
