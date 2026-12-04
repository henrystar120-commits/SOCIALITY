/** Return safe PostgreSQL diagnostics for operator-visible API responses. */
export function postgresDiagnostic(error) {
  const code = typeof error?.code === "string" ? error.code : "DATABASE_ERROR";
  const message = String(error?.message || "");
  const relation = error?.table || message.match(/relation\s+['\"]([^'\"]+)['\"]\s+does not exist/i)?.[1] || null;
  const column = error?.column || message.match(/column\s+['\"]([^'\"]+)['\"]\s+does not exist/i)?.[1] || null;
  return {
    code,
    relation: relation ? String(relation).slice(0, 160) : null,
    column: column ? String(column).slice(0, 160) : null,
    stage: code === "42P01" ? "missing_relation" : code === "42703" ? "missing_column" : code.startsWith("23") ? "constraint" : "database",
  };
}

export async function findMissingPublicRelations(client, names) {
  const requested = [...new Set((Array.isArray(names) ? names : []).map((name) => String(name).replace(/^public\./, "")).filter((name) => /^[a-z0-9_]+$/i.test(name)))];
  if (!requested.length) return [];
  const result = await client.query(
    `SELECT name FROM unnest($1::text[]) AS requested(name)
      WHERE to_regclass('public.' || requested.name) IS NULL ORDER BY name`,
    [requested],
  );
  return result.rows.map((row) => row.name);
}

/** Identify columns required by the feed routes before their main query runs. */
export async function findMissingPublicColumns(client, requirements) {
  const entries = Object.entries(requirements || {}).flatMap(([table, columns]) =>
    (Array.isArray(columns) ? columns : []).map((column) => [String(table).replace(/^public\./, ""), String(column)]),
  ).filter(([table, column]) => /^[a-z0-9_]+$/i.test(table) && /^[a-z0-9_]+$/i.test(column));
  if (!entries.length) return [];
  const tables = entries.map(([table]) => table);
  const columns = entries.map(([, column]) => column);
  const result = await client.query(
    `SELECT requested.table_name, requested.column_name
       FROM unnest($1::text[], $2::text[]) AS requested(table_name, column_name)
      LEFT JOIN information_schema.columns actual
        ON actual.table_schema='public'
       AND actual.table_name=requested.table_name
       AND actual.column_name=requested.column_name
      WHERE actual.column_name IS NULL
      ORDER BY requested.table_name, requested.column_name`,
    [tables, columns],
  );
  return result.rows.map((row) => `${row.table_name}.${row.column_name}`);
}
