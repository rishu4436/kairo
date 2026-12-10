import React, { useState } from 'react'
import { FlatList, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import Svg, { Line, Polyline } from 'react-native-svg'
import { api, errorText, money, percent, type Candle, type Feed, type Market } from './api'
import { Action, Card, DataSource, Icon, IconButton, Status, T, styles, useColors } from './design'

export function useMarkets(page=1) {
  return useQuery({queryKey:['public-markets',page],queryFn:({signal})=>api<Feed<Market>>('/markets?page='+page,{signal}),staleTime:30000,retry:false})
}
function sourceName(feed:Feed<unknown>){return typeof feed.attribution==='string'?feed.attribution:'Data by CoinGecko'}
export function MarketRow({market,onPress}:{market:Market;onPress:()=>void}) {
  const c=useColors()
  const change=market.change24hPct
  return <Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>[styles.between,{paddingVertical:13,borderBottomWidth:1,borderBottomColor:c.line,opacity:pressed?0.7:1}]}>
    <View style={[styles.row,{flex:1,gap:12}]}>
      <View style={{width:38,height:38,borderRadius:19,backgroundColor:c.surfaceRaised,alignItems:'center',justifyContent:'center'}}><T kind="label" color={c.action}>{market.symbol.slice(0,2)}</T></View>
      <View style={{flex:1}}><T kind="label" numberOfLines={2}>{market.name}</T><T kind="caption" color={c.muted}>{market.symbol.toUpperCase()}</T></View>
    </View>
    <View style={{alignItems:'flex-end'}}><T kind="label">{money(market.priceUsd)}</T><T kind="caption" color={change===null?c.muted:Number(change)<0?c.negative:c.positive}>{percent(change)}</T></View>
  </Pressable>
}
export function Markets({onOpen,watch,initialWatch=false}:{onOpen:(m:Market)=>void;watch:string[];initialWatch?:boolean}) {
  const [page,setPage]=useState(1),[search,setSearch]=useState(''),[watchOnly,setWatchOnly]=useState(initialWatch)
  const result=useMarkets(page),c=useColors(), needle=search.trim().toLowerCase()
  const rows=(result.data?.items??[]).filter(m=>(!watchOnly||watch.includes(m.id))&&(!needle||[m.name,m.symbol,m.id].some(x=>x.toLowerCase().includes(needle))))
  return <FlatList data={rows} keyExtractor={m=>m.id} renderItem={({item})=><MarketRow market={item} onPress={()=>onOpen(item)}/>} keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal:20,paddingVertical:16,paddingBottom:36}} refreshControl={<RefreshControl refreshing={result.isRefetching} onRefresh={()=>void result.refetch()} tintColor={c.action}/>}
    ListHeaderComponent={<View style={styles.stack}><T kind="heading">Markets</T>
      <View style={[styles.row,{borderRadius:12,paddingHorizontal:14,backgroundColor:c.surfaceRaised}]}><Icon name="search-outline" color={c.muted} size={20}/><TextInput value={search} onChangeText={setSearch} placeholder="Filter this market page" placeholderTextColor={c.muted} accessibilityLabel="Filter markets by name, symbol or ID" style={{flex:1,minHeight:48,color:c.text,fontSize:15,fontFamily:'KairoManrope'}} autoCapitalize="none" autoCorrect={false}/>{search.length>0&&<IconButton label="Clear search" name="close-outline" onPress={()=>setSearch('')}/>}</View>
      <View style={styles.row}>{['All assets','Watchlist'].map((name,i)=><Action key={name} primary={watchOnly===Boolean(i)} onPress={()=>setWatchOnly(Boolean(i))}>{name}</Action>)}</View>
      <View style={styles.between}><T kind="title">{watchOnly?'Watched assets':'Market prices'}</T><T kind="caption" color={c.muted}>Price / 24h</T></View></View>}
    ListEmptyComponent={<View style={{marginTop:16}}>{result.isPending?<Status message="Loading market data…"/>:result.isError?<Status message={errorText(result.error)} retry={()=>void result.refetch()}/>:<Status message={watchOnly?'No watched assets on this page. Open an asset and select the star to follow it.':'No assets match this filter on this page.'}/>}</View>}
    ListFooterComponent={<View style={{gap:6}}>{result.data&&<DataSource name={sourceName(result.data)} url={result.data.sourceUrl} when={result.data.observedAt} stale={result.data.freshness==='stale'}/>}
      {(page>1||result.data?.nextPage!=null)&&<View style={styles.between}><Action disabled={page===1} onPress={()=>setPage(page-1)}>Previous</Action><T kind="caption">Page {page}</T><Action disabled={result.data?.nextPage==null} onPress={()=>{if(result.data?.nextPage!=null)setPage(result.data.nextPage)}}>Next</Action></View>}</View>}
  />
}
function Chart({items}:{items:Candle[]}) {
  const c=useColors()
  const values=items.filter(c=>c.close!=null&&Number.isFinite(+c.close)&&Number.isFinite(Date.parse(c.time))).map(c=>({price:+c.close,time:Date.parse(c.time)})).sort((a,b)=>a.time-b.time)
  if(values.length<2||values[values.length-1].time===values[0].time) return <Status message="This period needs at least two observed prices."/>
  const low=Math.min(...values.map(v=>v.price)),high=Math.max(...values.map(v=>v.price))
  const start=values[0].time,end=values[values.length-1].time
  const points=values.map(v=>((v.time-start)/(end-start)*308+4).toFixed(2)+','+(high===low?65:120-(v.price-low)/(high-low)*108).toFixed(2)).join(' ')
  return <View accessible accessibilityLabel={'Closing price chart. Range '+money(String(low))+' to '+money(String(high))+'. '+values.length+' observations.'}><Svg width="100%" height={144} viewBox="0 0 316 140" preserveAspectRatio="none">
    {[16,65,118].map(y=><Line key={y} x1={0} x2={316} y1={y} y2={y} stroke={c.line} strokeWidth={0.8}/>)}<Polyline points={points} fill="none" stroke={c.action} strokeWidth={2.5} strokeLinejoin="round"/>
    </Svg><View style={styles.between}><T kind="caption" color={c.muted}>{new Date(start).toLocaleDateString()}</T><T kind="caption" color={c.muted}>{new Date(end).toLocaleDateString()}</T></View></View>
}
export function AssetDetail({market,watched,onWatch,onBack,onTrade,onEve,canTrade}:{market:Market;watched:boolean;onWatch:()=>void;onBack:()=>void;onTrade:()=>void;onEve:()=>void;canTrade:boolean}) {
  const [days,setDays]=useState(7),c=useColors()
  const series=useQuery({queryKey:['candles',market.id,days],queryFn:({signal})=>api<Feed<Candle>>('/markets/'+encodeURIComponent(market.id)+'/candles?days='+days,{signal}),staleTime:60000,retry:false})
  return <ScrollView contentContainerStyle={{paddingHorizontal:20,paddingBottom:32,gap:18}}>
    <View style={styles.between}><IconButton label="Back to markets" name="arrow-back-outline" onPress={onBack}/><IconButton label={watched?'Remove from watchlist':'Add to watchlist'} name={watched?'star':'star-outline'} active={watched} onPress={onWatch}/></View>
    <View><T kind="caption" color={c.action}>{market.symbol.toUpperCase()}</T><T kind="heading">{market.name}</T><T kind="hero">{money(market.priceUsd)}</T><T color={market.change24hPct==null?c.muted:Number(market.change24hPct)>=0?c.positive:c.negative}>{percent(market.change24hPct)} over 24h</T></View>
    <Card><View style={styles.between}><T kind="title">Price history</T><T kind="caption" color={c.muted}>USD</T></View>
      <View style={styles.row}>{[1,7,30,90].map(d=><Pressable key={d} accessibilityRole="button" accessibilityState={{selected:days===d}} onPress={()=>setDays(d)} style={{minHeight:48,flex:1,alignItems:'center',justifyContent:'center',backgroundColor:days===d?c.surfaceRaised:'transparent',borderRadius:12}}><T kind="label" color={days===d?c.action:c.muted}>{d}D</T></Pressable>)}</View>
      {series.isPending?<T color={c.muted}>Loading chart…</T>:series.data?<Chart items={series.data.items}/>:<Status message={errorText(series.error)} retry={()=>void series.refetch()}/>}
      {series.data&&<DataSource url={series.data.sourceUrl} when={series.data.observedAt} name={sourceName(series.data)} stale={series.data.freshness==='stale'}/>}</Card>
    <Card>{[['Market cap',market.marketCapUsd],['24h volume',market.volume24hUsd]].map(([key,value])=><View key={key} style={styles.between}><T color={c.muted}>{key}</T><T kind="label">{money(value,true)}</T></View>)}<DataSource when={market.asOf}/></Card>
    {canTrade&&<Action primary onPress={onTrade}>Review a Demo trade</Action>}<Action icon="sparkles-outline" onPress={onEve}>Ask EVE about this asset</Action>
  </ScrollView>
}
