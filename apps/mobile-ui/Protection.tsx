import React,{useState} from 'react'
import {ScrollView, TextInput, View} from 'react-native'
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query'
import {api,getDemoToken,errorText,money,type Mode} from './api'
import {Action,Card,DataSource,Status,T,styles,useColors} from './design'
export const auth = async <T,>(path:string, options: {body?:unknown; method?:'DELETE';signal?:AbortSignal} = {}) =>
  api<T>(path,{...options,token:await getDemoToken()})
type Rule={id:string;asset:string;direction:'above'|'below';threshold:string}
type Notice=Rule&{price:string;asOf:string;sourceUrl:string;readAt:string|null}
export function Protection({mode,scope,asset,onBack}:{mode:Mode;scope:string|null;asset?:string;onBack:()=>void}){
  const c=useColors(),cache=useQueryClient()
  const [assetId,setAsset]=useState(asset??'solana'),[direction,setDirection]=useState<'above'|'below'>('above'),[value,setValue]=useState('')
  const enabled=mode==='DEMO'&&!!scope
  const rules=useQuery({queryKey:['alerts',scope],queryFn:({signal})=>auth<{items:Rule[]}>('/alerts',{signal}),enabled,retry:false})
  const notices=useQuery({queryKey:['notifications',scope],queryFn:({signal})=>auth<{items:Notice[]}>('/notifications',{signal}),enabled,retry:false})
  const change=useMutation({mutationFn:async(req:{path:string;body?:unknown;method?:'DELETE'})=>{
    if(!enabled)throw new Error('Select a Demo account first.')
    return auth(req.path,{body:req.body,method:req.method})
  },onSuccess:()=>{void cache.invalidateQueries({queryKey:['alerts',scope]});void cache.invalidateQueries({queryKey:['notifications',scope]})}})
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20,gap:16}}>
    <View style={styles.between}><T kind="heading">Price alerts</T><Action onPress={onBack}>Close</Action></View>
    {!enabled?<Status message="Price alerts require an active Demo account."/>:<>
    <Card><T kind="title">New price alert</T><T kind="caption" color={c.muted}>CoinGecko asset ID</T>
    <TextInput accessibilityLabel="CoinGecko asset ID" autoCapitalize="none" autoCorrect={false} value={assetId} onChangeText={setAsset} maxLength={100} style={{color:c.text,minHeight:48,borderBottomColor:c.line,borderBottomWidth:1}}/>
    <View style={styles.row}>{(['above','below'] as const).map(d=><Action key={d} primary={d===direction} onPress={()=>setDirection(d)}>{d==='above'?'Crosses above':'Crosses below'}</Action>)}</View>
    <TextInput accessibilityLabel="Threshold price in USD" placeholder="Price in USD" placeholderTextColor={c.muted} value={value} onChangeText={setValue} inputMode="decimal" maxLength={48} style={{color:c.text,minHeight:48,borderBottomColor:c.line,borderBottomWidth:1}}/>
    <Action primary disabled={change.isPending||!/^([1-9]\d*|0)(\.\d+)?$/.test(value)||Number(value)<=0||!/^[-a-z0-9]+$/.test(assetId)} onPress={()=>change.mutate({path:'/alerts',body:{asset:assetId,direction,threshold:value}})}>Save alert</Action></Card>
    {change.isError&&<Status message={errorText(change.error)}/>}
    <T kind="title">Your rules</T>{rules.isError?<Status message={errorText(rules.error)} retry={()=>void rules.refetch()}/>:rules.data?.items.length?rules.data.items.map(r=><Card key={r.id}><T>{r.asset} · {r.direction} {money(r.threshold)}</T><Action disabled={change.isPending} onPress={()=>change.mutate({path:'/alerts/'+r.id,method:'DELETE'})}>Remove rule</Action></Card>):<T color={c.muted}>{rules.isPending?'Loading rules…':'No active price rules.'}</T>}
    <T kind="title">Notifications</T>{notices.isError?<Status message={errorText(notices.error)} retry={()=>void notices.refetch()}/>:notices.data?.items.length?notices.data.items.map(n=><Card key={n.id}><T>{n.asset} crossed {n.direction} {money(n.threshold)}</T><T kind="caption">Observed price · {money(n.price)}</T><DataSource when={n.asOf} url={n.sourceUrl}/>{!n.readAt&&<Action disabled={change.isPending} onPress={()=>change.mutate({path:'/notifications/'+n.id+'/read',body:{}})}>Mark as read</Action>}</Card>):<T color={c.muted}>{notices.isPending?'Loading notifications…':'No recorded price crossings.'}</T>}</>}
  </ScrollView>
}
