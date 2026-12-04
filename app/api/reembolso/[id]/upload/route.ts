import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { decodeSession } from "@/lib/session";
import { getReimbursement, saveReimbursement } from "@/lib/reimbursementStore";
import { saveUploadedFile } from "@/lib/fileUpload";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const item = getReimbursement(id);
  if (!item) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });

  // Admin pode sempre; o próprio solicitante pode enquanto estiver pendente
  const isAdmin = isAdminRequest(req);
  if (!isAdmin) {
    const userCookie = req.cookies.get("tb_user");
    const user = userCookie ? decodeSession(userCookie.value) : null;
    const isOwner = user?.email?.toLowerCase() === item.requester.email.toLowerCase();
    if (!isOwner) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
    if (item.status !== "pending") {
      return NextResponse.json({ error: "Só é possível anexar enquanto a solicitação está pendente." }, { status: 403 });
    }
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file || file.size === 0) {
      return NextResponse.json({ error: "Nenhum arquivo enviado" }, { status: 400 });
    }

    const filename = await saveUploadedFile(file, `reimb-${id}`);
    item.expense.receiptFile = filename;
    saveReimbursement(item);

    return NextResponse.json({ success: true, filename });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Erro ao salvar arquivo" }, { status: 500 });
  }
}
