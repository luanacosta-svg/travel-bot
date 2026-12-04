// Lista unificada de comprovantes de uma despesa.
// Dados antigos têm só receiptFile (string única); novos usam receiptFiles[].
export function receiptList(expense: { receiptFile?: string; receiptFiles?: string[] }): string[] {
  if (expense.receiptFiles && expense.receiptFiles.length > 0) return expense.receiptFiles;
  return expense.receiptFile ? [expense.receiptFile] : [];
}
