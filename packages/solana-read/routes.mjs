import { randomUUID } from 'node:crypto'

const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const programs = [
  ['SPL', 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'],
  ['TOKEN_2022', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'],
]
const maxResponseBytes = 4 * 1024 * 1024

export function isAddress(value) {
  if (typeof value !== 'string' || value.length < 32 || value.length > 44) return false
  let number = 0n
  let zeroes = 0
  while (value[zeroes] === '1') zeroes++
  for (const character of value) {
    const digit = alphabet.indexOf(character)
    if (digit < 0) return false
    number = number * 58n + BigInt(digit)
  }
  const digits = number ? number.toString(16).length : 0
  return zeroes + Math.ceil(digits / 2) === 32
}

function unsigned(value) {
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value)) throw new Error('Invalid RPC quantity')
  return BigInt(value)
}

async function boundedText(response) {
  if (!response.body) throw new Error('Missing RPC response')
  const reader = response.body.getReader()
  let bytes = 0
  const decoder = new TextDecoder()
  let output = ''
  try {
    for (;;) {
      const {value,done} = await reader.read()
      if (done) return output + decoder.decode()
      bytes += value.byteLength
      if (bytes > maxResponseBytes) throw new Error('RPC response too large')
      output += decoder.decode(value, {stream:true})
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export function createSolanaReader(endpoint, fetcher = fetch) {
  const url = new URL(endpoint)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('SOLANA_RPC_URL must use HTTPS')
  async function rpc(method, params) {
    const id = randomUUID()
    const response = await fetcher(url, {
      method:'POST', headers:{'content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id,method,params}),
      redirect:'error',signal:AbortSignal.timeout(9000),
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error('Solana RPC unavailable')
    }
    const reply = JSON.parse(await boundedText(response), (_key,value,context) =>
      typeof value === 'number' && /^\d+$/.test(context.source) ? context.source : value)
    if (reply.id !== id || reply.error || reply.result?.value === undefined) throw new Error('Invalid RPC response')
    return {value:reply.result.value, slot:unsigned(reply.result.context?.slot).toString()}
  }

  return async (owner) => {
    if (!isAddress(owner)) throw new Error('Invalid address')
    const commitment = 'confirmed'
    const nativeBalance = rpc('getBalance',[owner,{commitment}]).then(({value,slot}) => ({
      asset:{ mint:null,program:'NATIVE',symbol:'SOL',decimals:9,amountBaseUnits:unsigned(value).toString() },
      slot,
    }))
    const tokenBalances = programs.map(async ([program,programId]) => {
      const {value,slot} = await rpc('getTokenAccountsByOwner',[owner,{programId},{commitment,encoding:'jsonParsed'}])
      if (!Array.isArray(value)) throw new Error('Invalid token accounts')
      const byMint = new Map()
      for (const row of value) {
        const info = row?.account?.data?.parsed?.info
        const decimals = Number(info?.tokenAmount?.decimals)
        const mint = info?.mint
        if (row?.account?.owner !== programId || info?.owner !== owner || !isAddress(mint) ||
            !Number.isInteger(decimals) || decimals < 0 || decimals > 255) throw new Error('Invalid token balance')
        const amount = unsigned(info.tokenAmount.amount)
        if (!amount) continue
        const old = byMint.get(mint)
        if (old && old.decimals !== decimals) throw new Error('Conflicting token decimals')
        byMint.set(mint,{mint,program,decimals,amount:amount+(old?.amount ?? 0n)})
      }
      const assets = Array.from(byMint.values(), ({amount,...info}) => ({...info,amountBaseUnits:amount.toString()}))
      return {assets,slot}
    })
    const [native,...tokens] = await Promise.allSettled([nativeBalance,...tokenBalances])
    const assets = native.status === 'fulfilled' ? [native.value.asset] : []
    const coverage = {native:native.status === 'fulfilled',spl:tokens[0].status === 'fulfilled',token2022:tokens[1].status === 'fulfilled'}
    if (!Object.values(coverage).some(Boolean)) throw new Error('Solana RPC unavailable')
    for (const token of tokens) {
      if (token.status === 'fulfilled') assets.push(...token.value.assets)
    }
    return {
      address:owner, network:'mainnet-beta', mode:'LIVE', source:'Solana RPC', observedAt:new Date().toISOString(),
      coverage, assets, slots:[native,...tokens].map(result => result.status === 'fulfilled' ? result.value.slot : null),
    }
  }
}

export async function registerSolanaRead(app, {rpcUrl, fetcher = fetch}) {
  const read = rpcUrl ? createSolanaReader(rpcUrl,fetcher) : null
  app.get('/v1/public-wallets/:address/overview', {config:{rateLimit:{max:10,timeWindow:'1 minute'}}}, async (request,reply) => {
    const error = (status,code,message) => reply.status(status).send({error:{code,message},requestId:request.id})
    const {address} = request.params
    if (!isAddress(address)) return error(400,'INVALID_ADDRESS','Enter a valid Solana address.')
    if (!read) return error(503,'SOLANA_RPC_NOT_CONFIGURED','Mainnet wallet data is unavailable.')
    try {
      return {data:await read(address),requestId:request.id}
    } catch {
      return error(503,'SOLANA_RPC_UNAVAILABLE','Mainnet wallet data is temporarily unavailable.')
    }
  })
}
