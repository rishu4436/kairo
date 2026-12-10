import React, {useEffect, useRef, useState} from 'react'
import {ScrollView, TextInput, View} from 'react-native'
import {amountUnits, assets, demo, errorText, units, type Account, type Mode, type Quote, type Receipt} from './api'
import {Action, Card, DataSource, Icon, IconButton, Status, T, styles, useColors} from './design'

export function Trade({mode,account,accountError,refresh,initialAmount='',onChooseDemo}:{mode:Mode;account?:Account;accountError?:string;refresh:()=>void;initialAmount?:string;onChooseDemo:()=>void}){
  const c=useColors(), [reversed,reverse]=useState(false),[text,setText]=useState(initialAmount),[quote,setQuote]=useState<Quote>(),[receipt,setReceipt]=useState<Receipt>()
  const [status,setStatus]=useState(''),[busy,setBusy]=useState(false),[now,setNow]=useState(Date.now())
  const lock=useRef(false),revision=useRef(0),mounted=useRef(true)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;revision.current++}},[])
  useEffect(()=>{if(!quote)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[quote])
  useEffect(()=>{setQuote(undefined);revision.current++},[account?.epoch,account?.id,mode])
  const from=assets[reversed?1:0], to=assets[reversed?0:1]
  const available=account?.balances.find(b=>b.mint===from.mint)?.amountBaseUnits??'0'
  const amount=amountUnits(text,from.decimals)
  const short=!!amount&&!!account&&BigInt(amount)>BigInt(available)
  const remaining=quote?Math.max(0,Math.floor((Date.parse(quote.expiresAt)-now)/1000)):0
  const edit=(next:string)=>{revision.current++;setText(next);setQuote(undefined);setStatus('');setReceipt(undefined)}
  async function submit(confirm:boolean){
    if(lock.current||mode!=='DEMO'||!account||!amount||short)return
    const generation=revision.current
    lock.current=true;setBusy(true);setStatus('')
    try{
      if(confirm&&quote){
        if(Date.parse(quote.expiresAt)<=Date.now()||quote.epoch!==account.epoch)throw new Error('This quote expired. Request a fresh quote.')
        const result=await demo<Receipt>('fill',{mode,expectedEpoch:account.epoch,idempotencyKey:'fill-'+quote.quoteId,quoteId:quote.quoteId,minOutputBaseUnits:quote.minOutputBaseUnits})
        refresh()
        if(mounted.current&&generation===revision.current){setReceipt(result);setQuote(undefined);setText('')}
      }else{
        const result=await demo<Quote>('quote',{mode,expectedEpoch:account.epoch,inputMint:from.mint,outputMint:to.mint,amountBaseUnits:amount,slippageBps:50})
        if(result.mode!=='DEMO'||result.epoch!==account.epoch||result.inputMint!==from.mint||result.outputMint!==to.mint||result.amountBaseUnits!==amount)throw new Error('The quote does not match this request.')
        if(mounted.current&&generation===revision.current){setNow(Date.now());setQuote(result);setReceipt(undefined)}
      }
    }catch(e){if(mounted.current&&generation===revision.current)setStatus(errorText(e))}
    finally{lock.current=false;if(mounted.current)setBusy(false)}
  }
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20,paddingTop:12,gap:16}}>
    <T kind="heading">Trade</T>
    {mode==='LIVE'?<><Card><Icon name="shield-checkmark-outline" color={c.action}/><T kind="title">Live trading</T><T color={c.muted}>Live execution requires a verified provider and wallet authorization. Spot simulation is available in Demo.</T></Card><Action onPress={onChooseDemo}>Switch to Demo</Action></>:<>
      <View style={styles.between}><T kind="title">Spot swap</T><T kind="label" color={c.action}>Demo · simulated</T></View>
      <Card><View style={styles.between}><T color={c.muted}>You pay</T><T kind="label">{from.symbol}</T></View>
        <TextInput accessibilityLabel={'Amount to pay in '+from.symbol} placeholder="0.00" value={text} onChangeText={edit} editable={!busy} placeholderTextColor={c.disabled} inputMode="decimal" keyboardType="decimal-pad" maxLength={60} style={{fontFamily:'KairoInter',fontSize:32,color:c.text,minHeight:48}}/>
        <View style={styles.between}><T kind="caption" color={c.muted}>Available · {account?units(available,from.decimals):'—'} {from.symbol}</T><Action disabled={!account||busy||available==='0'} onPress={()=>edit(units(available,from.decimals))}>MAX</Action></View>
      </Card>
      <View style={{alignItems:'center'}}><IconButton name="swap-vertical" label="Reverse swap direction" onPress={()=>{if(!busy){reverse(!reversed);edit('')}}}/></View>
      <Card><View style={styles.between}><T color={c.muted}>You receive{quote?' · estimated':''}</T><T kind="label">{to.symbol}</T></View>
        <T kind="heading">{quote?units(quote.outputBaseUnits,to.decimals):'—'}</T></Card>
      {short&&<T kind="caption" color={c.warning}>Amount exceeds your available Demo balance.</T>}
      {text&&!amount&&<T kind="caption" color={c.warning}>Enter a positive amount with up to {from.decimals} decimal places.</T>}
      {accountError&&<Status message={accountError} retry={refresh}/>}
      {status&&<Status message={status}/>}
      {quote&&<Card><T kind="title">Review simulated swap</T><T kind="caption" color={c.muted}>CoinGecko reference-price model · 0.50% slippage limit</T>
        {([['Minimum received',quote.minOutputBaseUnits],['Modeled price impact',quote.impactBaseUnits],['Modeled fee',quote.feeBaseUnits]] as const).map(([name,value])=><View key={name} style={styles.between}><T kind="caption">{name}</T><T kind="label">{units(value,to.decimals)} {to.symbol}</T></View>)}
        <T kind="caption" color={remaining?c.muted:c.warning}>{remaining?'Quote expires in '+remaining+'s':'Quote expired'}</T><DataSource/>
      </Card>}
      <Action primary disabled={busy||!account||!amount||short} onPress={()=>void submit(Boolean(quote&&remaining>0))}>{busy?'Working…':quote&&remaining?'Confirm Demo swap':quote?'Refresh quote':'Review Demo swap'}</Action>
      {receipt&&<Card><Icon name="checkmark-circle-outline" color={c.positive}/><T kind="title">Demo swap recorded</T><T kind="caption">{receipt.receiptId}</T><T kind="caption" color={c.muted}>{new Date(receipt.createdAt).toLocaleString()}</T></Card>}
    </>}
  </ScrollView>
}
