import React, { createContext, useContext } from 'react'
import { Image, Linking, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import tokens from '../../docs/build-package/branding/DESIGN-TOKENS.json'
import type { ThemeName } from './api'

export const images = {
  symbol: require('../../docs/build-package/branding/KAIRO-symbol.png'),
  wordmark: require('../../docs/build-package/branding/KAIRO-wordmark.png'),
  eve: require('../../docs/build-package/branding/EVE-character.png'),
  avatar: require('../../docs/build-package/branding/EVE-avatar.png'),
}
export const fonts = {
  KairoManrope: require('./assets/fonts/Manrope.ttf'),
  KairoInter: require('./assets/fonts/Inter.ttf'),
}
const colors = (mode: ThemeName) => ({
  ...tokens.colors[mode],
  action: mode === 'dark' ? tokens.colors.brandActionDark : tokens.colors.brandActionLight,
  onAction: mode === 'dark' ? '#151326' : '#FFFFFF',
  positive: mode === 'dark' ? tokens.colors.positiveDark : tokens.colors.positiveLight,
  negative: mode === 'dark' ? tokens.colors.negativeDark : tokens.colors.negativeLight,
  warning: mode === 'dark' ? tokens.colors.warningDark : tokens.colors.warningLight,
})
const ColorContext = createContext(colors('dark'))
export const useColors = () => useContext(ColorContext)
export function Design({theme,children}:{theme:ThemeName;children:React.ReactNode}) {
  return <ColorContext.Provider value={colors(theme)}>{children}</ColorContext.Provider>
}
export type IconName = keyof typeof Ionicons.glyphMap
export function Icon({name,color,size=22}:{name:IconName;color?:string;size?:number}) {
  const c=useColors()
  return <Ionicons name={name} size={size} color={color ?? c.text} />
}
export function T({children,kind='body',color,style,numberOfLines}:{children:React.ReactNode;kind?:'body'|'hero'|'heading'|'title'|'caption'|'label'|'amount';color?:string;style?:StyleProp<TextStyle>;numberOfLines?:number}) {
  const c=useColors()
  return <Text numberOfLines={numberOfLines} style={[styles.text, styles[kind], {color:color??c.text},style]}>{children}</Text>
}
export function Brand() {
  const c=useColors()
  return <View accessible accessibilityLabel="Kairo" style={styles.brand}>
    <Image source={images.symbol} resizeMode="contain" style={{width:28,height:28}} />
    <Image source={images.wordmark} resizeMode="contain" style={{width:81,height:18,tintColor:c.text}} />
  </View>
}
export function IconButton({label,name,onPress,active}:{label:string;name:IconName;onPress:()=>void;active?:boolean}) {
  const c=useColors()
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({pressed})=>[styles.iconButton,{opacity:pressed?0.65:1}]}>
    <Icon name={name} color={active?c.action:c.text} size={22}/>
  </Pressable>
}
export function Action({children,onPress,primary=false,disabled=false,icon}:{children:string;onPress:()=>void;primary?:boolean;disabled?:boolean;icon?:IconName}){
  const c=useColors()
  const color=primary?c.onAction:c.text
  return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={({pressed})=>[styles.button,{backgroundColor:primary?c.action:c.surfaceRaised,borderColor:primary?c.action:c.line,opacity:disabled?0.5:pressed?0.75:1}]}>
    {icon && <Icon name={icon} color={color} size={18}/>}<T kind="label" color={color}>{children}</T>
  </Pressable>
}
export function Card({children,style}:{children:React.ReactNode;style?:StyleProp<ViewStyle>}) {
  const c=useColors()
  return <View style={[styles.card,{backgroundColor:c.surface,borderColor:c.line},style]}>{children}</View>
}
export function Status({message,retry}:{message:string;retry?:()=>void}) {
  const c=useColors()
  return <Card><View style={styles.row}><Icon name="information-circle-outline" color={c.muted} size={19}/><T kind="caption" color={c.muted} style={{flex:1}}>{message}</T></View>{retry && <Action onPress={retry}>Retry</Action>}</Card>
}
export function DataSource({name,url,when,stale}:{name?:string;url?:string;when?:string|null;stale?:boolean}) {
  const c=useColors()
  const date=when?new Date(when):null
  const time=date && Number.isFinite(+date)?' · '+date.toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):''
  const label=(name ?? 'Data by CoinGecko')+time+(stale?' · Stale':'')
  const safeUrl=url && /^https:\/\/(?:www\.)?(?:coingecko\.com|geckoterminal\.com)(?:\/|$)/.test(url)?url:'https://www.coingecko.com/'
  return <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={()=>void Linking.openURL(safeUrl).catch(()=>{})} style={{minHeight:48,justifyContent:'center'}}><T kind="caption" color={c.muted}>{label} ↗</T></Pressable>
}
export const styles=StyleSheet.create({
  text:{fontFamily:'KairoManrope'},body:{fontSize:15,lineHeight:22},
  hero:{fontSize:36,fontFamily:'KairoInter',fontWeight:'700',fontVariant:['tabular-nums'],letterSpacing:-1.2},
  heading:{fontSize:27,fontWeight:'800',letterSpacing:-0.8},title:{fontSize:20,fontWeight:'700',letterSpacing:-0.35},
  amount:{fontSize:18,fontFamily:'KairoInter',fontWeight:'600',fontVariant:['tabular-nums']},label:{fontSize:14,fontWeight:'700'},caption:{fontSize:13,lineHeight:19},
  brand:{flexDirection:'row',alignItems:'center',gap:6},iconButton:{alignItems:'center',justifyContent:'center',minWidth:48,minHeight:48},
  button:{minHeight:48,borderWidth:1,borderRadius:12,paddingVertical:10,paddingHorizontal:16,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:8},
  card:{borderWidth:1,borderRadius:16,padding:16,gap:12},row:{flexDirection:'row',gap:8,alignItems:'center'},between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},stack:{gap:16},
})
