import React,{useState} from 'react'
import {Image, Pressable, RefreshControl, ScrollView, View} from 'react-native'
import {assets, type Account, type Balance, type Feed,type Market,type Mode,units} from './api'
import {Action,Card,DataSource,Icon,IconButton,images,Status,T,styles,useColors,type IconName} from './design'
import {MarketRow} from './markets'

export type Wallet = {
  address?:string; connecting?:boolean; connect:()=>Promise<unknown>; disconnect:()=>Promise<unknown>
  loadOverview?:(address:string,signal:AbortSignal)=>Promise<{balances:Balance[]; asOf:string; network:'mainnet-beta';source:string}>
}
export function Home({mode,account,error,live,liveError,wallet,feed,watch,onWallet,onOpen,onTab,onEve,onActivity,onRefresh,refreshing,watchError}:{mode:Mode;account?:Account;error?:string;live?:Awaited<ReturnType<NonNullable<Wallet['loadOverview']>>>;liveError?:string;wallet?:Wallet;feed?:Feed<Market>;watch:string[];watchError?:string;onWallet:()=>void;onOpen:(m:Market)=>void;onTab:(tab:'Markets'|'Trade'|'Wealth'|'Portfolio')=>void;onEve:()=>void;onActivity:()=>void;onRefresh:()=>void;refreshing:boolean}){
  const c=useColors(),[hidden,hide]=useState(false)
  const balances=mode==='DEMO'?account?.balances:live?.balances
  const asset=mode==='DEMO'?assets[0]:assets[1], raw=balances?.find(b=>b.mint===asset.mint)?.amountBaseUnits
  const n=balances?units(raw??'0',asset.decimals):null
  const [integer,frac]=n?.split('.')??[]
  const display=integer?.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(frac?'.'+frac:'')
  const list=feed?.items.filter(m=>watch.includes(m.id))??[]
  const actions:[IconName,string,()=>void][]=[['swap-horizontal-outline','Trade',()=>onTab('Trade')],['compass-outline','Markets',()=>onTab('Markets')],['layers-outline','Wealth',()=>onTab('Wealth')],['time-outline','Activity',onActivity]]
  return <ScrollView contentContainerStyle={{padding:20,paddingTop:10,paddingBottom:32,gap:20}} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.action}/>}>
    <T kind="heading">Your money, in motion</T>
    <Card style={{backgroundColor:c.surface,padding:18,gap:6}}>
      <View style={styles.between}><T kind="caption" color={c.muted}>{mode==='DEMO'?'Available virtual balance':'Wallet SOL balance'}</T><IconButton label={hidden?'Show balance':'Hide balance'} name={hidden?'eye-off-outline':'eye-outline'} onPress={()=>hide(!hidden)}/></View>
      <View style={[styles.row,{alignItems:'baseline',flexWrap:'wrap'}]}><T kind="hero">{hidden?'••••':n==null?'—':display}</T><T kind="label" color={c.action}>{asset.symbol}</T></View>
      <View style={[styles.between,{marginTop:8,paddingTop:12,borderTopWidth:1,borderTopColor:c.line}]}><T kind="caption" color={c.muted}>{mode==='DEMO'?'Demo ledger':wallet?.address?wallet.address.slice(0,6)+'…'+wallet.address.slice(-5):'Self-custody wallet'}</T><Pressable onPress={()=>mode==='LIVE'&&!wallet?.address?onWallet():onTab('Portfolio')} accessibilityRole="button" style={{minHeight:48,justifyContent:'center'}}><T kind="label" color={c.action}>{mode==='LIVE'&&!wallet?.address?'Connect wallet':'View portfolio'} ↗</T></Pressable></View>
    </Card>
    {mode==='LIVE'&&live&&<T kind="caption" color={c.muted}>{live.source} · mainnet-beta · {new Date(live.asOf).toLocaleString()}</T>}
    {(mode==='DEMO'?error:liveError)&&<Status message={(mode==='DEMO'?error:liveError)!} retry={onRefresh}/>}
    <View style={styles.row}>{actions.map(([icon,title,fn])=><Pressable key={title} accessibilityRole="button" onPress={fn} style={({pressed})=>({flex:1,minHeight:70,alignItems:'center',justifyContent:'center',borderRadius:12,backgroundColor:c.surfaceRaised,gap:5,opacity:pressed?0.7:1})}><Icon name={icon} color={c.action} size={22}/><T kind="caption">{title}</T></Pressable>)}</View>
    <Pressable accessibilityRole="button" onPress={onEve} style={({pressed})=>({opacity:pressed?0.75:1})}><Card style={{flexDirection:'row',alignItems:'center',gap:12}}>
      <Image source={images.avatar} resizeMode="contain" style={{width:58,height:64}}/><View style={{flex:1,gap:4}}><T kind="label" color={c.action}>EVE · Daily insight</T><T>{mode==='DEMO'&&balances?'Explore your virtual holdings.':'Explore an asset with EVE.'}</T><T kind="caption" color={c.muted}>Ask a question ↗</T></View>
    </Card></Pressable>
    <View><T kind="title">Watchlist</T>{list.map(m=><MarketRow key={m.id} market={m} onPress={()=>onOpen(m)}/>)}{list.length>0&&feed&&<DataSource name={feed.attribution} url={feed.sourceUrl} when={feed.observedAt} stale={feed.freshness==='stale'}/>}{list.length===0&&<View style={{paddingVertical:14,gap:12}}><T color={c.muted}>{watchError??(watch.length?'Market prices for your watchlist are unavailable.':'Star an asset in Markets to follow its price.')}</T><Action onPress={()=>onTab('Markets')}>Explore markets</Action></View>}</View>
  </ScrollView>
}
