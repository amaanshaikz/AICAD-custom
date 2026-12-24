import { NextResponse } from "next/server";
import { createChat, listChats } from "@/lib/data";
import { handle } from "@/lib/http";

export const GET = handle(async () => NextResponse.json(await listChats()));

export const POST = handle(async () => NextResponse.json(await createChat(), { status: 201 }));
