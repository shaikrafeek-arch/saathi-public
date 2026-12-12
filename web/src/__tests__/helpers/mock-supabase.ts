import { createInitialPreviewState } from "@/lib/supabase/demo-data";

export interface RecordedQuery {
  table: string;
  op: "select" | "insert" | "update" | "delete";
  columns?: string;
  payload?: unknown;
  filters: Array<{ method: string; column: string; value: unknown }>;
  limitCount?: number;
}

export interface MockTableResult {
  data: unknown;
  error: { message: string } | null;
}

export type TableHandler = (query: RecordedQuery) => MockTableResult | Promise<MockTableResult>;

function evalOrClause(row: Record<string, unknown>, expr: string): boolean {
  const parts = expr.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.some((part) => {
    const dotParts = part.split(".");
    if (dotParts.length < 3) return true;
    const col = dotParts[0];
    const op = dotParts[1];
    const val = dotParts.slice(2).join(".");
    const rowVal = row[col];
    if (op === "is" && val === "null") return rowVal === null || rowVal === undefined;
    if (op === "gte") return typeof rowVal === "string" && rowVal >= val;
    if (op === "gt") return typeof rowVal === "string" && rowVal > val;
    if (op === "eq") return String(rowVal ?? "") === val;
    return true;
  });
}

export function applyQueryFilters<T extends Record<string, unknown>>(
  rows: T[],
  filters: RecordedQuery["filters"]
): T[] {
  return rows.filter((row) =>
    filters.every((f) => {
      if (f.method === "eq") return row[f.column] === f.value;
      if (f.method === "neq") return row[f.column] !== f.value;
      if (f.method === "in" && Array.isArray(f.value)) {
        return f.value.includes(row[f.column]);
      }
      if (f.method === "gt") {
        const rv = row[f.column];
        return typeof rv === "string" && typeof f.value === "string" ? rv > f.value : true;
      }
      if (f.method === "gte") {
        const rv = row[f.column];
        return typeof rv === "string" && typeof f.value === "string" ? rv >= f.value : true;
      }
      if (f.method === "not" && typeof f.value === "object" && f.value !== null) {
        const { operator, value } = f.value as { operator: string; value: string };
        if (operator === "in" && typeof value === "string") {
          const items = value
            .replace(/^\(/, "")
            .replace(/\)$/, "")
            .split(",")
            .map((s) => s.trim());
          return !items.includes(String(row[f.column] ?? ""));
        }
      }
      if (f.method === "or" && typeof f.value === "string") {
        return evalOrClause(row, f.value);
      }
      return true;
    })
  );
}

export interface MockSupabaseOptions {
  tables?: Record<string, TableHandler>;
  rpc?: (fn: string, params: Record<string, unknown>) => MockTableResult | Promise<MockTableResult>;
  storage?: {
    upload?: (path: string, body: unknown, opts?: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
    remove?: (paths: string[]) => Promise<{ data: unknown; error: { message: string } | null }>;
    createSignedUrl?: (path: string, expiresIn: number) => Promise<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
  };
}

export interface MockQueryBuilder extends PromiseLike<MockTableResult> {
  select: (columns?: string) => MockQueryBuilder;
  insert: (payload: unknown) => MockQueryBuilder;
  update: (payload: unknown) => MockQueryBuilder;
  delete: () => MockQueryBuilder;
  eq: (column: string, value: unknown) => MockQueryBuilder;
  neq: (column: string, value: unknown) => MockQueryBuilder;
  in: (column: string, values: unknown[]) => MockQueryBuilder;
  gt: (column: string, value: unknown) => MockQueryBuilder;
  gte: (column: string, value: unknown) => MockQueryBuilder;
  not: (column: string, operator: string, value: unknown) => MockQueryBuilder;
  or: (filters: string) => MockQueryBuilder;
  order: (column: string, opts?: unknown) => MockQueryBuilder;
  limit: (count: number) => MockQueryBuilder;
  single: () => Promise<MockTableResult>;
  maybeSingle: () => Promise<MockTableResult>;
}

export function createMockServiceClient(options: MockSupabaseOptions = {}) {
  const queries: RecordedQuery[] = [];

  const from = (table: string): MockQueryBuilder => {
    const query: RecordedQuery = {
      table,
      op: "select",
      filters: [],
    };

    const execute = async (expectSingle: boolean): Promise<MockTableResult> => {
      queries.push({ ...query, filters: [...query.filters] });
      const handler = options.tables?.[table];
      if (!handler) {
        return { data: expectSingle ? null : [], error: null };
      }
      const res = await handler(query);
      if (expectSingle && Array.isArray(res.data)) {
        return { data: res.data[0] ?? null, error: res.error };
      }
      return res;
    };

    const builder: MockQueryBuilder = {
      select(columns?: string) {
        query.columns = columns;
        return builder;
      },
      insert(payload: unknown) {
        query.op = "insert";
        query.payload = payload;
        return builder;
      },
      update(payload: unknown) {
        query.op = "update";
        query.payload = payload;
        return builder;
      },
      delete() {
        query.op = "delete";
        return builder;
      },
      eq(column: string, value: unknown) {
        query.filters.push({ method: "eq", column, value });
        return builder;
      },
      neq(column: string, value: unknown) {
        query.filters.push({ method: "neq", column, value });
        return builder;
      },
      in(column: string, values: unknown[]) {
        query.filters.push({ method: "in", column, value: values });
        return builder;
      },
      gt(column: string, value: unknown) {
        query.filters.push({ method: "gt", column, value });
        return builder;
      },
      gte(column: string, value: unknown) {
        query.filters.push({ method: "gte", column, value });
        return builder;
      },
      not(column: string, operator: string, value: unknown) {
        query.filters.push({ method: "not", column, value: { operator, value } });
        return builder;
      },
      or(filters: string) {
        query.filters.push({ method: "or", column: "*", value: filters });
        return builder;
      },
      order() {
        return builder;
      },
      limit(count: number) {
        query.limitCount = count;
        return builder;
      },
      single() {
        return execute(true);
      },
      maybeSingle() {
        return execute(true);
      },
      then(onFulfilled, onRejected) {
        return execute(false).then(onFulfilled, onRejected);
      },
    };

    return builder;
  };

  const rpc = async (fn: string, params: Record<string, unknown> = {}) => {
    if (options.rpc) {
      return options.rpc(fn, params);
    }
    return { data: null, error: null };
  };

  const storage = {
    from: () => ({
      upload:
        options.storage?.upload ??
        (async (path: string) => ({ data: { path }, error: null })),
      remove:
        options.storage?.remove ??
        (async () => ({ data: [], error: null })),
      createSignedUrl:
        options.storage?.createSignedUrl ??
        (async (path: string) => ({
          data: { signedUrl: `https://example.supabase.co/storage/v1/object/sign/saathi-vault/${path}?token=mock` },
          error: null,
        })),
    }),
  };

  return { from, rpc, storage, queries };
}

export interface MockAuthUser {
  id: string;
  email?: string | null;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

export function createMockAuthServerClient(
  user: MockAuthUser | null,
  error: { message: string } | null = null,
  exchangeError: { message: string } | null = null
) {
  return {
    auth: {
      getUser: async () => ({
        data: { user },
        error,
      }),
      exchangeCodeForSession: async () => ({
        data: { session: null, user },
        error: exchangeError,
      }),
    },
  };
}

export function setLiveTestEnv() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-saathi.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_mock_anon_key_for_vitest";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_mock_service_role_key_for_vitest";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
}

export function setPreviewTestEnv() {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
}

export function resetPreviewGlobals() {
  const g = globalThis as unknown as {
    __saathiPreviewState?: ReturnType<typeof createInitialPreviewState>;
    __saathiPreviewTokens?: Map<string, unknown>;
  };
  g.__saathiPreviewState = createInitialPreviewState();
  g.__saathiPreviewTokens = new Map();
}
