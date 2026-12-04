import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { decodeSession } from "@/lib/session";
import { getReimbursement, saveReimbursement } from "@/lib/reimbursementStore";
import { saveUploadedFile } from "@/lib/fileUpload";
import { receiptList } from "@/lib/receipts";

type Ctx = { params: Promise<{ id: string }> };

// Admin pode sempre; o próprio solicitante pode enquanto estiver pendente
function authorize(req: NextRequest, item: { status: string; requester: { email: string } }) {
  if (isAdminRequest(req)) return null;
  const userCookie = req.cookies.get("tb_user");
  const user = userCookie ? decodeSession(userCookie.value) : null;
  const isOwner = user?.email?.toLowerCase() === item.requester.email.toLowerCase();
  if (!isOwner) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  if (item.status !== "pending") {
    return NextResponse.json({ error: "Só é possível alterar anexos enquanto a solicitação está pendente." }, { status: 403 });
  }
  return null;
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const item = getReimbursement(id);
  if (!item) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });

  const denied = authorize(req, item);
  if (denied) return denied;

  try {
    const formData = await req.formData();
    const files = formData.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);

    if (files.length === 0) {
      return NextResponse.json({ error: "Nenhum arquivo enviado" }, { status: 400 });
    }

    const current = receiptList(item.expense);
    const added: string[] = [];
    for (const file of files) {
      added.push(await saveUploadedFile(file, `reimb-${id}`, 25 * 1024 * 1024));
    }

    const all = [...current, ...added];
    item.expense.receiptFiles = all;
    item.expense.receiptFile = all[0]; // compatibilidade com código/dados antigos
    saveReimbursement(item);

    return NextResponse.json({ success: true, files: all });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao salvar arquivo";
    console.error(err);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const item = getReimbursement(id);
  if (!item) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });

  const denied = authorize(req, item);
  if (denied) return denied;

  try {
    const { filename } = await req.json() as { filename?: string };
    if (!filename) return NextResponse.json({ error: "Arquivo não informado" }, { status: 400 });

    const remaining = receiptList(item.expense).filter((f) => f !== filename);
    item.expense.receiptFiles = remaining;
    item.expense.receiptFile = remaining[0];
    saveReimbursement(item);

    return NextResponse.json({ success: true, files: remaining });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Erro ao remover anexo" }, { status: 500 });
  }
}
