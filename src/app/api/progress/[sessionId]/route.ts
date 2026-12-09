import { getProgress } from "@/lib/progressSocket";
import { NextRequest, NextResponse } from "next/server";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  if (!sessionId) {
    return NextResponse.json({ error: "Session ID required" }, { status: 400 });
  }

  const progress = getProgress(sessionId);

  if (!progress) {
    return NextResponse.json(
      { 
        total: 0,
        processed: 0,
        percent: 0,
        statusText: "Initializing..."
      },
      { status: 200 }
    );
  }

  return NextResponse.json(progress, { status: 200 });
}
