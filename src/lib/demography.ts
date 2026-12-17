export type DemographicDataset = {
  headers: string[];
  rows: string[][];
  numericColumns: number[];
};

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (character === "\n" || character === "\r") {
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
      if (character === "\r" && text[index + 1] === "\n") index += 1;
    } else {
      field += character;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);
  return rows;
}

function parseNumeric(value: string): number | null {
  const normalized = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!normalized) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

export function parseDemographicCsv(text: string): DemographicDataset {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) >
    (firstLine.match(/,/g)?.length ?? 0)
      ? ";"
      : ",";
  const parsedRows = parseCsvRows(text.replace(/^\uFEFF/, ""), delimiter);

  if (parsedRows.length < 2) {
    throw new Error("Le CSV doit contenir une ligne d’en-tête et des données.");
  }
  if (parsedRows.length > 5001) {
    throw new Error("Le fichier dépasse la limite de 5000 lignes.");
  }

  const headers = parsedRows[0].map((header, index) =>
    header || `Colonne ${index + 1}`,
  );
  const rows = parsedRows
    .slice(1)
    .map((row) => headers.map((_, index) => row[index] ?? ""));
  const numericColumns = headers
    .map((_, columnIndex) => {
      const values = rows
        .map((row) => parseNumeric(row[columnIndex]))
        .filter((value): value is number => value !== null);
      return values.length >= Math.max(2, Math.ceil(rows.length * 0.6))
        ? columnIndex
        : -1;
    })
    .filter((columnIndex) => columnIndex >= 0);

  if (numericColumns.length === 0) {
    throw new Error("Aucune colonne numérique exploitable n’a été détectée.");
  }

  return { headers, rows, numericColumns };
}

export function getNumericValue(value: string): number | null {
  return parseNumeric(value);
}
