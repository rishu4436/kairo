import React, { useEffect, useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { Action, Card, DataSource, Icon, Status, T, styles, useColors, type IconName } from '../mobile-ui/design'
import { assets, demo, errorText, USDC, type Account, type Feed, type Market, type Quote } from '../mobile-ui/api'
import {
  comparableRates, current, decimal, evaluateExit, exitRequest, fromBaseUnits, projectCapital, valuePortfolio,
  type CapitalScenario, type ExitQuote, type Mode, type Opportunity, type Position, type Scope,
} from '../../packages/wealth'

type Snapshot = { scope: Scope; positions: Position[] }
export type WealthProps = {
  mode: Mode; account?: Account | null; markets?: Feed<Market> | null
  snapshot?: Snapshot | null; opportunities?: Opportunity[]
}
const nullable = (value?: string | null) => value == null ? 'Unavailable' : usd(value)
function usd(value: string) {
  const amount = decimal(value)
  const [whole, fraction] = amount.abs().toFixed(2).split('.')
  return (amount.lt(0) ? '−$' : '$') + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction
}
const kindName: Record<Position['kind'], string> = {
  spot: 'Assets', savings: 'Savings', borrow: 'Debt', staking: 'Staking', vault: 'Vaults', rwa: 'RWA', perpEquity: 'Perps',
}
function demoSnapshot(account: Account, markets?: Feed<Market> | null): Snapshot {
  const scope: Scope = { mode: 'DEMO', accountId: account.id, epoch: account.epoch }
  const positions = account.balances.map((balance) => {
    const asset = assets.find(a => a.mint === balance.mint)
    const item = asset && markets?.items.find(m => m.id === asset.id)
    const time = item?.asOf ? Date.parse(item.asOf) : NaN
    const known = item?.priceUsd != null && Number.isFinite(time) && markets && markets.freshness.toLowerCase() === 'fresh'
    return {
      id: balance.mint, scope, kind: 'spot' as const, mint: balance.mint,
      symbol: asset?.symbol ?? balance.mint, decimals: balance.decimals,
      units: fromBaseUnits(balance.amountBaseUnits, balance.decimals),
      price: known ? { source: markets.source, sourceUrl: markets.sourceUrl, usd: item.priceUsd!,
        asOf: item.asOf!, expiresAt: new Date(time + 120_000).toISOString() } : null,
    }
  })
  return { scope, positions }
}
function resolveSnapshot(props: WealthProps) {
  if (props.snapshot && props.snapshot.scope.mode === props.mode) return props.snapshot
  if (props.mode === 'DEMO' && props.account?.mode === 'DEMO') return demoSnapshot(props.account, props.markets)
  return null
}
function useClock() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}
function Field({label,value,onChange}:{label:string;value:string;onChange:(value:string)=>void}) {
  const c = useColors()
  return <View style={{gap:4}}><T kind="caption" color={c.muted}>{label}</T>
    <TextInput accessibilityLabel={label} inputMode="decimal" value={value} onChangeText={onChange}
      maxLength={42} style={{minHeight:48,borderWidth:1,borderColor:c.line,backgroundColor:c.surfaceRaised,
        color:c.text,borderRadius:12,paddingHorizontal:12,fontFamily:'KairoInter',fontSize:16}}/>
  </View>
}
function Select<TValue extends string>({values, value, choose}:{values:readonly TValue[];value:TValue;choose:(v:TValue)=>void}) {
  const c=useColors()
  return <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{values.map(option =>
    <Pressable key={option} accessibilityRole="button" accessibilityState={{selected:value===option}}
      onPress={()=>choose(option)} style={{minHeight:48,justifyContent:'center',paddingHorizontal:12,borderRadius:12,
        backgroundColor:value===option?c.action:c.surfaceRaised}}>
      <T kind="label" color={value===option?c.onAction:c.text}>{option}</T></Pressable>)}</View>
}
function Fact({name,value}:{name:string;value:string}) {
  const c=useColors()
  return <View style={styles.between}><T kind="caption" color={c.muted} style={{flex:1}}>{name}</T>
    <T kind="label" style={{flexShrink:1,textAlign:'right'}}>{value}</T></View>
}
function CapitalCalculator() {
  const c=useColors()
  const [side,setSide]=useState<'Supply'|'Borrow'>('Supply')
  const [basis,setBasis]=useState<'APR'|'APY'>('APR')
  const [principal,setPrincipal]=useState('')
  const [annualRatePct,setRate]=useState('')
  const [days,setDays]=useState('365')
  const [fee,setFee]=useState('0')
  const [assetShockPct,setShock]=useState('0')
  const [result,setResult]=useState<ReturnType<typeof projectCapital> | null>(null)
  const [message,setMessage]=useState('')
  function update<TValue,>(setter: (v:TValue)=>void) {
    return (v:TValue) => { setter(v); setResult(null); setMessage('') }
  }
  function calculate() {
    try {
      if (!/^\d{1,4}$/.test(days)) throw new Error('Use whole days from 1 through 3,650.')
      const input: CapitalScenario = {principal, annualRatePct, days:Number(days), basis, fee, assetShockPct,
        side:side==='Borrow'?'borrow':'supply'}
      setResult(projectCapital(input)); setMessage('')
    } catch(error) {setResult(null); setMessage(errorText(error))}
  }
  return <Card><T kind="title">Capital simulator</T>
    <T kind="caption" color={c.muted}>Model a position using your own rate and price assumptions.</T>
    <Select values={['Supply','Borrow']} value={side} choose={update(setSide)}/>
    <Field label="Starting value (USD)" value={principal} onChange={update(setPrincipal)}/>
    <Select values={['APR','APY']} value={basis} choose={update(setBasis)}/>
    <Field label={'Assumed annual '+basis+' (%)'} value={annualRatePct} onChange={update(setRate)}/>
    <Field label="Holding period (days)" value={days} onChange={update(setDays)}/>
    <Field label="Price change at exit (%)" value={assetShockPct} onChange={update(setShock)}/>
    <Field label="Total fees at exit (USD)" value={fee} onChange={update(setFee)}/>
    <Action primary onPress={calculate}>Calculate scenario</Action>
    {message ? <T kind="caption" color={c.warning}>{message}</T> : null}
    {result && <><Fact name={side==='Borrow'?'Estimated amount owed':'Estimated proceeds'} value={usd(result.scenarioValueUsd)}/>
      <Fact name="Interest before price change" value={usd(result.interestUsd)}/>
      <Fact name="Total change from starting value" value={usd(result.changeUsd)}/>
      <T kind="caption" color={c.muted}>{basis==='APR'?'Simple interest':'Effective annual compounding'} on a 365-day year. Price change applies to the ending position. Fees are applied once. Taxes, liquidity costs and liquidation are excluded.</T></>}
  </Card>
}
const sections: {kind:Opportunity['kind']; name:string;icon:IconName;detail:string}[]=[
  {kind:'savings',name:'Savings',icon:'wallet-outline',detail:'Supply assets and compare variable rates'},
  {kind:'borrow',name:'Borrow',icon:'swap-vertical-outline',detail:'Collateral, debt and available liquidity'},
  {kind:'staking',name:'Staking',icon:'layers-outline',detail:'Native and liquid staking'},
  {kind:'vault',name:'Vaults',icon:'lock-closed-outline',detail:'Managed strategies and exit terms'},
]
function MarketCards({kind,offers,now}:{kind:Opportunity['kind'];offers:Opportunity[];now:number}) {
  const [selected,setSelected]=useState<string[]>([])
  const c=useColors()
  const visible=offers.filter(o=>o.kind===kind)
  const chosen=visible.filter(o=>selected.includes(o.id))
  let comparison=''
  if(chosen.length===2) {
    try {
      const spread=comparableRates(chosen[0],chosen[1],now)
      comparison=chosen[0].venue+' minus '+chosen[1].venue+' is '+spread.differencePercentagePoints+' percentage points.'
    } catch (error) {comparison=errorText(error)}
  }
  return <>{visible.length===0 && <Status message="A verified provider rate and its withdrawal or repayment terms are required before this market can be shown."/>}
    {visible.map(o=><Card key={o.id}><T kind="title">{o.venue} · {o.symbol}</T>
      <Fact name={'Annual '+o.basis} value={current(o.observation,now)?o.annualRatePct+'%':'Stale'}/>
      <Fact name="Available liquidity" value={o.liquidityUnits==null?'Unavailable':o.liquidityUnits+' '+o.symbol}/>
      <Fact name="Exit delay" value={o.exitDelay??'Unavailable'}/><Fact name="Fees" value={o.fees??'Unavailable'}/>
      <T kind="caption" color={c.muted}>{o.risks.join(' · ') || 'Risk assessment unavailable.'}</T>
      <T kind="caption" color={c.muted}>{o.observation.source} · {o.observation.asOf}</T>
      <Action onPress={()=>setSelected(selected.includes(o.id)?selected.filter(id=>id!==o.id):[...selected.slice(-1),o.id])}>
        {selected.includes(o.id)?'Remove from comparison':'Compare rate'}</Action></Card>)}
    {comparison ? <Status message={comparison}/> : null}
  </>
}
export function WealthScreen(props: WealthProps) {
  const c=useColors(), now=useClock()
  const [section,setSection]=useState<Opportunity['kind']|'capital'|null>(null)
  const snapshot=resolveSnapshot(props)
  const value=snapshot && valuePortfolio(snapshot.scope,snapshot.positions,now)
  return <View style={styles.stack}><T kind="heading">Wealth</T>
    <Card><T kind="caption" color={c.muted}>Deposited capital · {props.mode==='DEMO'?'Demo':'Live'}</T>
      <T kind="hero">{nullable(value?.depositedUsd)}</T>
      <Fact name="Liabilities" value={nullable(value?.debtUsd)}/></Card>
    {sections.map(s=><View key={s.kind} style={{gap:8}}>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:s.kind===section}} onPress={()=>setSection(s.kind===section?null:s.kind)}>
        <Card><View style={styles.row}><Icon name={s.icon} color={c.action}/><View style={{flex:1}}>
          <T kind="label">{s.name}</T><T kind="caption" color={c.muted}>{s.detail}</T></View>
          <Icon name={s.kind===section?'chevron-up':'chevron-down'} color={c.muted} size={16}/></View></Card></Pressable>
      {s.kind===section && <MarketCards key={props.mode+s.kind} kind={s.kind} offers={props.opportunities??[]} now={now}/>}
    </View>)}
    <Action icon="calculator-outline" onPress={()=>setSection(section==='capital'?null:'capital')}>{section==='capital'?'Close capital simulator':'Open capital simulator'}</Action>
    {section==='capital' && <CapitalCalculator key={props.mode}/>}
  </View>
}
type SavedQuote = Quote & {marketData:{source:string;sourceUrl:string;observedAt:string}; model:string}
function ExitEstimate({position,now}:{position:Position;now:number}) {
  const c=useColors()
  const [size,setSize]=useState<'25%'|'50%'|'75%'|'100%'>('100%')
  const [quote,setQuote]=useState<ExitQuote | null>(null)
  const [message,setMessage]=useState('')
  const [loading,setLoading]=useState(false)
  const active=React.useRef(0)
  useEffect(()=>()=>{active.current++},[])
  const request=(()=>{try {return exitRequest(position,parseInt(size,10))} catch {return null}})()
  let result: ReturnType<typeof evaluateExit> | null = null, invalid=''
  if(request && quote) {
    try {result=evaluateExit(request,quote,USDC,now)} catch (error) {invalid=errorText(error)}
  }
  async function preview() {
    if (!request || position.scope.mode!=='DEMO' || position.scope.epoch==null) return
    const sequence=++active.current
    setLoading(true); setMessage(''); setQuote(null)
    try {
      const q=await demo<SavedQuote>('quote',{mode:'DEMO',expectedEpoch:position.scope.epoch,inputMint:position.mint,
        outputMint:USDC,amountBaseUnits:request.inputBaseUnits,slippageBps:50})
      if (q.mode!=='DEMO' || q.epoch!==request.scope.epoch) throw new Error('The Demo account changed. Refresh the position.')
      const candidate:ExitQuote={...request,inputMint:q.inputMint,inputBaseUnits:q.amountBaseUnits,
        outputMint:q.outputMint,outputSymbol:'USDC',outputDecimals:6,outputBaseUnits:q.outputBaseUnits,minOutputBaseUnits:q.minOutputBaseUnits,
        fees:fromBaseUnits(q.feeBaseUnits,6)+' virtual USDC included',
        observation:{source:q.marketData.source,sourceUrl:q.marketData.sourceUrl,asOf:q.marketData.observedAt,expiresAt:q.expiresAt}}
      evaluateExit(request,candidate,USDC,Date.now())
      if (active.current===sequence) setQuote(candidate)
    } catch(error) {if(active.current===sequence) setMessage(errorText(error))}
    finally {if(active.current===sequence) setLoading(false)}
  }
  if (position.scope.mode==='LIVE') return <Status message="A verified position-sized sell route is required for a Live exit estimate."/>
  if (position.kind!=='spot' || position.mint===USDC || !assets.some(a=>a.mint===position.mint)) return null
  return <Card><T kind="title">Exit estimate</T>
    <Select values={['25%','50%','75%','100%']} value={size} choose={v=>{active.current++;setLoading(false);setQuote(null);setMessage('');setSize(v)}}/>
    {request && <Fact name="Position size" value={fromBaseUnits(request.inputBaseUnits,position.decimals)+' '+position.symbol}/>}
    {request && position.price && current(position.price,now) &&
      <Fact name="Indicative market value" value={usd(decimal(fromBaseUnits(request.inputBaseUnits,position.decimals)).mul(decimal(position.price.usd)).toFixed())}/>}
    <Action onPress={()=>void preview()} disabled={!request||loading}>{loading?'Retrieving estimate…':'Estimate Demo exit'}</Action>
    {!request && <T kind="caption" color={c.warning}>This allocation rounds to zero token units.</T>}
    {message || invalid ? <T kind="caption" color={c.warning}>{message || invalid}</T>:null}
    {result && quote && <><Fact name="Estimated proceeds" value={result.estimated+' virtual USDC'}/>
      <Fact name="Minimum at 0.5% tolerance" value={result.minimum+' virtual USDC'}/><Fact name="Modeled fee" value={result.fees}/>
      <DataSource name={'Simulated quote · '+quote.observation.source} url={quote.observation.sourceUrl} when={quote.observation.asOf}/>
      <T kind="caption" color={c.muted}>Preview uses the Demo pricing model. No order is placed.</T></>}
  </Card>
}
export function PortfolioScreen(props:WealthProps) {
  const c=useColors(), now=useClock()
  const snapshot=resolveSnapshot(props)
  const value=snapshot && valuePortfolio(snapshot.scope,snapshot.positions,now)
  const [selected,setSelected]=useState('')
  const [filter,setFilter]=useState<'All'|'Assets'|'DeFi'|'Perps'|'RWA'|'Debt'>('All')
  const category=(p:Position)=>p.kind==='spot'?'Assets':p.kind==='rwa'?'RWA':p.kind==='perpEquity'?'Perps':p.kind==='borrow'?'Debt':'DeFi'
  const filtered=value?.rows.filter(r=>filter==='All'||category(r.position)===filter)??[]
  const scopeKey=snapshot?JSON.stringify(snapshot.scope):''
  return <View style={styles.stack}><T kind="heading">Portfolio</T>
    <Card><T kind="caption" color={c.muted}>{value?.missing?'Priced net worth':'Net worth'} · {props.mode==='DEMO'?'Demo':'Live'}</T>
      <T kind="hero">{value && value.rows.length>value.missing?usd(value.pricedNetUsd):value?.rows.length===0?'$0.00':'Unavailable'}</T>
      {value && value.missing>0 && <T kind="caption" color={c.warning}>{value.rows.length-value.missing} of {value.rows.length} positions have a fresh USD mark.</T>}
      {props.markets && value?.rows.some(r=>r.position.price) &&
        <DataSource name={props.markets.attribution} url={props.markets.sourceUrl} when={props.markets.observedAt}/>}
    </Card>
    {!value ? <Status message={props.mode==='DEMO'?'Load the Demo account to see balances.':'Verified Live holdings are required to value this account.'}/>:
      <><Select values={['All','Assets','DeFi','Perps','RWA','Debt']} value={filter} choose={setFilter}/>
        {filtered.length===0 && <Status message="This account has no holdings in this category."/>}
        {filtered.map(row=>{
          const p=row.position, key=scopeKey+p.id
          return <View key={key} style={{gap:8}}>
            <Pressable accessibilityRole="button" accessibilityState={{expanded:selected===key}} onPress={()=>setSelected(selected===key?'':key)}>
              <Card><View style={styles.between}><View style={{flex:1}}><T kind="label">{p.symbol}</T><T kind="caption" color={c.muted}>{p.units} · {kindName[p.kind]}</T></View>
                <T kind="amount">{nullable(row.signedUsd)}</T><Icon name={selected===key?'chevron-up':'chevron-down'} size={16} color={c.muted}/></View></Card>
            </Pressable>
            {selected===key && <><Card><Fact name="Cost basis" value={nullable(p.costBasisUsd)}/>
              <Fact name="Unrealized PnL" value={nullable(row.unrealizedPnlUsd)}/>
              <T kind="caption" color={c.muted}>{p.mint}</T>
              {p.price && <T kind="caption" color={c.muted}>{p.price.source} · {p.price.asOf}</T>}</Card>
              <ExitEstimate key={key+'-'+p.units} position={p} now={now}/></>}
          </View>
        })}
      </>}
  </View>
}
