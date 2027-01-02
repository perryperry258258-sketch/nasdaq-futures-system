import { NextResponse } from "next/server";
import { checkAdminSession } from "@/lib/adminAuth";
import { loadPaperH1aStore } from "@/lib/paperH1aStore";
import { paperH1aHealth } from "@/lib/paperH1aRun";
import { emptyPaperH1aState } from "@/lib/paperH1aTypes";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!checkAdminSession(req)) {
    return NextResponse.json({ error: "未登入" }, { status: 401 });
  }
  try {
    const { state, journal } = await loadPaperH1aStore();
    return NextResponse.json({
      state,
      health: paperH1aHealth(state),
      journalTail: journal.slice(-20),
    });
  } catch (err) {
    const message = (err as Error).message;
    return NextResponse.json(
      { state: emptyPaperH1aState(), health: paperH1aHealth(emptyPaperH1aState()), warning: message },
      { status: 200 }
    );
  }
}
