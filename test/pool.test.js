'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { singleNodePool, PRIMARY_PORT, sleep } = require('./helpers.js')

async function backendPid(pool) {
  const [row] = await pool.query('select pg_backend_pid() as pid')
  return row.pid
}

async function preparedCount(pool) {
  const [row] = await pool.query('select count(*)::int as n from pg_prepared_statements')
  return row.n
}

test('maxCachedStatements bounds prepared statements on the server', async () => {
  const pool = singleNodePool(PRIMARY_PORT, { poolSize: 1, maxCachedStatements: 3 })
  try {
    for (let i = 0; i < 10; i += 1) await pool.query(`select ${i}::int as n`)
    assert.ok((await preparedCount(pool)) <= 3)
  } finally {
    await pool.end()
  }
})

test('maxCachedStatements 0 keeps every prepared statement', async () => {
  const pool = singleNodePool(PRIMARY_PORT, { poolSize: 1, maxCachedStatements: 0 })
  try {
    for (let i = 0; i < 10; i += 1) await pool.query(`select ${i}::int as n`)
    assert.ok((await preparedCount(pool)) >= 11)
  } finally {
    await pool.end()
  }
})

test('maxLifetimeMs replaces a connection that is too old', async () => {
  const pool = singleNodePool(PRIMARY_PORT, { poolSize: 1, maxLifetimeMs: 300 })
  try {
    const first = await backendPid(pool)
    await sleep(500)
    const second = await backendPid(pool)
    assert.notEqual(second, first)
  } finally {
    await pool.end()
  }
})

test('idleTimeoutMs replaces an idle connection and sets idle_session_timeout', async () => {
  const pool = singleNodePool(PRIMARY_PORT, { poolSize: 1, maxLifetimeMs: 0, idleTimeoutMs: 300 })
  try {
    const [row] = await pool.query("select current_setting('idle_session_timeout') as value")
    assert.equal(row.value, '30300ms')
    const first = await backendPid(pool)
    await sleep(100)
    assert.equal(await backendPid(pool), first)
    await sleep(500)
    assert.notEqual(await backendPid(pool), first)
  } finally {
    await pool.end()
  }
})
