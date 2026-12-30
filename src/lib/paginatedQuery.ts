export type PagedQueryResult<T> = {
  data: T[] | null
  error: { message: string } | null
}

/**
 * Read every row from a range-paginated Supabase/PostgREST query.
 * The default page size stays below the common PostgREST max-rows setting.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PagedQueryResult<T>>,
  pageSize = 500,
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error('Page size must be a positive integer.')
  }

  const rows: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1)
    if (error) throw new Error(error.message)

    const page = data ?? []
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}
