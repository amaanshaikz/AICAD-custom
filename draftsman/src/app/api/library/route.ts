import { NextResponse } from "next/server";
import { listLibrary } from "@/lib/data";
import { handle } from "@/lib/http";

export const GET = handle(async () => NextResponse.json(await listLibrary()));
