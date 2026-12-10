import assert from 'node:assert/strict'
import test from 'node:test'
import { createSolanaReader, isAddress } from '../routes.mjs'

const owner = '11111111111111111111111111111111'
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

test('requires a base58 public key of exactly 32 bytes', () => {
  assert.equal(isAddress(owner),true)
  assert.equal(isAddress(usdc),true)
  for (const bad of ['1'.repeat(33),'z'.repeat(44),'l'.repeat(32),owner.slice(1)]) {
    assert.equal(isAddress(bad),false)
  }
})

test('preserves u64 precision, groups token balances, isolates unavailable programs', async () => {
  const read = createSolanaReader('https://rpc.example.test', async (_url,options) => {
    assert.equal(options.redirect,'error')
    const {id,method,params} = JSON.parse(options.body)
    assert.equal(params[0],owner)
    if (method === 'getBalance') {
      return new Response('{"id":"'+id+'","result":{"context":{"slot":42},"value":9007199254740993}}')
    }
    const program = params[1].programId
    if (program.startsWith('Tokenz')) return new Response(null,{status:429})
    const sample = amount => ({account:{owner:program,data:{parsed:{info:{
      owner,mint:usdc,tokenAmount:{amount,decimals:6},
    }}}}})
    return Response.json({id,result:{context:{slot:43},value:[sample('100'),sample('77')]}})
  })
  const result=await read(owner)
  assert.equal(result.mode,'LIVE')
  assert.deepEqual(result.coverage,{native:true,spl:true,token2022:false})
  assert.deepEqual(result.assets.map(row=>row.amountBaseUnits),['9007199254740993','177'])
  assert.deepEqual(result.slots,['42','43',null])
})

test('rejects redirects, invalid data and total upstream failure', async () => {
  const read = createSolanaReader('https://rpc.example.test', async () => new Response(null,{status:503}))
  await assert.rejects(read(owner), /RPC unavailable/)
  await assert.rejects(read('bad'),/Invalid address/)
  assert.throws(() => createSolanaReader('http://rpc.example.test'),/HTTPS/)
})
