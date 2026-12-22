const { createInterface } = require('node:readline/promises')
const { Writable } = require('node:stream')

const endpoint = 'https://api.dongyuanwai.cn/api/v1/app-config/mood-entries'

async function readSettings() {
  let hideInput = true
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (hideInput) callback()
      else process.stdout.write(chunk, encoding, callback)
    },
  })
  const input = createInterface({ input: process.stdin, output, terminal: true })
  const cancel = new AbortController()
  input.once('close', () => cancel.abort())
  const options = { signal: cancel.signal }

  try {
    process.stdout.write('粘贴管理员访问令牌后回车（输入不会显示）\n> ')
    const token = (await input.question('', options)).trim()
    hideInput = false
    process.stdout.write('\n')
    if (!token) throw new Error('请输入管理员访问令牌。')

    const value = (await input.question('输入 true 显示，或 false 隐藏\n> ', options)).trim()
    if (value !== 'true' && value !== 'false') throw new Error('请输入 true 或 false。未发送修改请求。')
    return { token, isCheck: value === 'true' }
  } finally {
    input.close()
  }
}

async function requestConfig(options = {}) {
  const response = await fetch(endpoint, {
    ...options,
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  })
  if (response.status === 401) throw new Error('令牌无效或已过期，请重新登录后获取令牌。')
  if (response.status === 403) throw new Error('当前账号不在管理员白名单中。')
  if (response.status === 404) throw new Error('正式后端还未提供此接口（HTTP 404）。')
  if (!response.ok) throw new Error(`接口返回 HTTP ${response.status}。`)

  const config = await response.json()
  if (typeof config?.isCheck !== 'boolean') throw new Error('接口没有返回有效的 isCheck 值。')
  return config.isCheck
}

async function main() {
  const { token, isCheck } = await readSettings()
  const saved = await requestConfig({
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ isCheck }),
  })
  if (saved !== isCheck) throw new Error(`接口返回的保存值为 ${saved}，与输入不一致。`)

  const current = await requestConfig().catch((error) => {
    throw new Error(`接口已返回保存成功，读取当前值时失败：${error.message}`)
  })
  if (current !== isCheck) throw new Error(`接口已返回保存成功，但随后读到 isCheck=${current}，请核对当前设置。`)

  console.log(`保存成功，已查到 isCheck=${current}。开发版和体验版的三个心情入口${current ? '显示' : '隐藏'}。`)
}

main().catch((error) => {
  console.error(error.name === 'AbortError' ? '\n已取消。' : error.message)
  process.exitCode = error.name === 'AbortError' ? 130 : 1
})
