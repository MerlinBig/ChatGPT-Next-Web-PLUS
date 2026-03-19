import mysql, { Pool, PoolOptions, RowDataPacket } from 'mysql2/promise'

// Environment variables for MySQL configuration
// Ensure these are set in your .env file
const {
  MYSQL_HOST = 'localhost',
  MYSQL_PORT = '3306',
  MYSQL_USER = 'root',
  MYSQL_PASSWORD = '',
  MYSQL_DATABASE = '',
  // Optional: connection pool tuning
  MYSQL_CONN_LIMIT = '10',
  MYSQL_ENABLE_LOG = 'false',
} = process.env

// Build pool options
const poolOptions: PoolOptions = {
  host: MYSQL_HOST,
  port: Number(MYSQL_PORT),
  user: MYSQL_USER,
  password: MYSQL_PASSWORD,
  database: MYSQL_DATABASE,
  waitForConnections: true,
  connectionLimit: Number(MYSQL_CONN_LIMIT) || 10,
  queueLimit: 0,
  // Support large packets if resumes can be big when parsed
  // rowsAsArray: false,
}

// Singleton pattern to avoid creating multiple pools during Next.js dev HMR
let globalAny = global as unknown as { __MYSQL_POOL__?: Pool }

export const mysqlPool: Pool =
  globalAny.__MYSQL_POOL__ || mysql.createPool(poolOptions)

if (!globalAny.__MYSQL_POOL__) {
  globalAny.__MYSQL_POOL__ = mysqlPool
}

// Simple query helper
export async function query<T extends RowDataPacket[] = RowDataPacket[]>(
  sql: string,
  params?: any[] | Record<string, any>
): Promise<T> {
  const enableLog = MYSQL_ENABLE_LOG === 'true'
  if (enableLog) {
    console.log('[MySQL] query:', sql, params || [])
  }
  const [rows] = await mysqlPool.query<T>(sql, params as any)
  return rows
}

// Execute helper (for INSERT/UPDATE/DELETE)
export async function execute(
  sql: string,
  params?: any[] | Record<string, any>
) {
  const enableLog = MYSQL_ENABLE_LOG === 'true'
  if (enableLog) {
    console.log('[MySQL] execute:', sql, params || [])
  }
  const [result] = await mysqlPool.execute(sql, params as any)
  return result
}

// Health check (optional): call this in an API route to verify connectivity
export async function ping(): Promise<boolean> {
  try {
    const conn = await mysqlPool.getConnection()
    await conn.ping()
    conn.release()
    return true
  } catch (err) {
    console.error('[MySQL] ping failed:', err)
    return false
  }
}

// Example typed select helper (optional)
export async function selectOne<T = any>(
  sql: string,
  params?: any[] | Record<string, any>
): Promise<T | null> {
  const rows = await query<RowDataPacket[]>(sql, params)
  if (rows && rows.length > 0) return (rows[0] as unknown) as T
  return null
}
