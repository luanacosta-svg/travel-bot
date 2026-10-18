import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { saveReimbursement } from "@/lib/reimbursementStore";
import { saveUploadedFile } from "@/lib/fileUpload";
import { sendReimbursementBatchNotification } from "@/lib/email";
import { decodeSession } from "@/lib/session";
import type { ReimbursementRequest } from "@/types";

export async function POST(req: NextRequest) {
  const cookie = req.cookies.get("tb_user");
  if (!cookie) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const session = decodeSession(cookie.value);
  if (!session) return NextResponse.json({ error: "Sessão inválida" }, { status: 401 });

  try {
    const formData = await req.formData();
    const count = parseInt(String(formData.get("count") ?? "1"));
    const savedItems: ReimbursementRequest[] = [];
    const batchId = count > 1 ? uuidv4() : undefined;

    for (let i = 0; i < count; i++) {
      const id = uuidv4();
      let receiptFile: string | undefined;
      const file = formData.get(`file_${i}`) as File | null;
      if (file && file.size > 0) {
        try {
          // 25 MB por comprovante: generoso para fotos/PDFs, mas protege a
          // instância de 512 MB do Render (já reiniciou por falta de memória)
          receiptFile = await saveUploadedFile(file, `reimb-${id}`, 25 * 1024 * 1024);
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Arquivo inválido";
          return NextResponse.json(
            { error: `Despesa ${i + 1} — comprovante "${file.name}": ${msg}` },
            { status: 400 }
          );
        }
      }

      const item: ReimbursementRequest = {
        id,
        createdAt: new Date().toISOString(),
        status: "pending",
        requester: { name: session.name, email: session.email },
        expense: {
          description: String(formData.get(`description_${i}`) ?? ""),
          category: String(formData.get(`category_${i}`) ?? "outros"),
          date: String(formData.get(`date_${i}`) ?? ""),
          amount: parseFloat(String(formData.get(`amount_${i}`) ?? "0")),
          receiptFile,
        },
        ...(batchId ? { batchId } : {}),
      };

      saveReimbursement(item);
      savedItems.push(item);
    }

    sendReimbursementBatchNotification(savedItems).catch((e) => console.error("Email error:", e));

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Erro ao processar solicitação" }, { status: 500 });
  }
}
