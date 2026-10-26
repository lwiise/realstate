import { NextResponse } from "next/server";
import { createInquiry } from "@/lib/cms";

function text(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

export async function POST(request: Request) {
  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const name = text(payload.name, 200);
  const phone = text(payload.phone, 50);
  const message = text(payload.message, 5000);

  if (!name || !phone || !message) {
    return NextResponse.json(
      { error: "Le nom, le telephone et le message sont obligatoires." },
      { status: 400 }
    );
  }

  const propertyId = Number(payload.propertyId);

  try {
    const id = await createInquiry({
      propertyId: Number.isInteger(propertyId) && propertyId > 0 ? propertyId : null,
      propertyTitle: text(payload.propertyTitle, 300) || null,
      name,
      email: text(payload.email, 200) || null,
      phone,
      message,
      sourcePage: text(payload.sourcePage, 100) || "site web",
    });

    return NextResponse.json({ ok: true, id });
  } catch (error) {
    console.error("[inquiries] Failed to store inquiry", error);
    return NextResponse.json({ error: "Enregistrement impossible pour le moment." }, { status: 500 });
  }
}
