import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';

// Loosely typed wrapper: react-native-webview's class typings lag behind the React 19 type packages.
const WebView = RNWebView as unknown as React.ComponentType<Record<string, unknown> & { ref?: React.Ref<{ injectJavaScript: (js: string) => void }> }>;
import { decodePolyline, type LatLng } from '@chaloride/core';
import { colors } from '@chaloride/shared';

/**
 * Real map without API keys or cost: MapLibre GL JS + OpenFreeMap vector tiles (© OpenStreetMap contributors),
 * rendered in a WebView. Works in Expo Go, standalone builds and on the web.
 * Swap for react-native-maps + Google later if you want (Copilot task in docs/COPILOT_TASKS.md).
 */
export interface MapMarker { id: string; lat: number; lng: number; kind: 'pickup' | 'drop' | 'driver' | 'me' | 'stop' | 'heat'; label?: string; heading?: number | null; weight?: number }
export interface MapProps {
  center?: LatLng;
  zoom?: number;
  markers?: MapMarker[];
  polyline?: string | null;
  fit?: boolean;
  onTap?: (p: LatLng) => void;
  style?: StyleProp<ViewStyle>;
}

const HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" rel="stylesheet"/>
<script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
<style>html,body,#m{margin:0;height:100%;width:100%;background:#F1F5F9}
.mk{border-radius:50%;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.pickup{width:18px;height:18px;background:${colors.success}}.drop{width:18px;height:18px;background:${colors.danger};border-radius:4px}
.me{width:16px;height:16px;background:#2563EB}.stop{width:14px;height:14px;background:${colors.primary}}
.driver{width:30px;height:30px;background:${colors.accent};display:flex;align-items:center;justify-content:center;font:700 15px sans-serif;color:${colors.primary}}
.heat{background:rgba(245,158,11,.35);border:2px solid ${colors.accent};color:${colors.primary};font:700 12px sans-serif;display:flex;align-items:center;justify-content:center}
.lbl{position:absolute;top:-26px;left:50%;transform:translateX(-50%);white-space:nowrap;background:${colors.primary};color:#fff;font:600 11px sans-serif;padding:2px 6px;border-radius:6px}
.maplibregl-ctrl-attrib{font-size:10px}</style></head><body><div id="m"></div><script>
var map,markers={},pending=null,ready=false;
function post(o){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(o))}
function init(c,z){map=new maplibregl.Map({container:'m',style:'https://tiles.openfreemap.org/styles/liberty',center:[c.lng,c.lat],zoom:z,attributionControl:{compact:true}});
map.on('load',function(){map.addSource('route',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
map.addLayer({id:'route',type:'line',source:'route',paint:{'line-color':'${colors.primary}','line-width':5,'line-opacity':.85},layout:{'line-cap':'round','line-join':'round'}});
ready=true;if(pending){update(pending);pending=null}post({type:'ready'})});
map.on('click',function(e){post({type:'tap',lat:e.lngLat.lat,lng:e.lngLat.lng})});
map.on('error',function(){post({type:'error'})})}
function update(s){if(!ready){pending=s;return}
var seen={};(s.markers||[]).forEach(function(m){seen[m.id]=1;var mk=markers[m.id];
if(!mk){var el=document.createElement('div');el.className='mk '+m.kind;if(m.kind==='driver')el.innerHTML='<span style="display:inline-block">&#10148;</span>';
if(m.kind==='heat'){var sz=26+(m.weight||1)*10;el.style.width=sz+'px';el.style.height=sz+'px';el.textContent=m.label||''}
else if(m.label){var l=document.createElement('div');l.className='lbl';l.textContent=m.label;el.appendChild(l)}
mk=new maplibregl.Marker({element:el}).setLngLat([m.lng,m.lat]).addTo(map);markers[m.id]=mk}else{mk.setLngLat([m.lng,m.lat])}
if(m.kind==='driver'&&m.heading!=null&&mk.getElement().firstChild){mk.getElement().firstChild.style.transform='rotate('+(m.heading-90)+'deg)'}});
Object.keys(markers).forEach(function(k){if(!seen[k]){markers[k].remove();delete markers[k]}});
map.getSource('route').setData({type:'FeatureCollection',features:s.line&&s.line.length?[{type:'Feature',geometry:{type:'LineString',coordinates:s.line}}]:[]});
var pts=(s.markers||[]).filter(function(m){return m.kind!=='heat'}).map(function(m){return [m.lng,m.lat]}).concat(s.line||[]);
if(s.fit&&pts.length>1){var b=pts.reduce(function(b,p){return b.extend(p)},new maplibregl.LngLatBounds(pts[0],pts[0]));map.fitBounds(b,{padding:60,maxZoom:16,duration:400})}
else if(s.center){map.easeTo({center:[s.center.lng,s.center.lat],duration:400})}}
</script></body></html>`;

export function Map({ center, zoom = 14, markers = [], polyline, fit = true, onTap, style }: MapProps) {
  const ref = useRef<{ injectJavaScript: (js: string) => void }>(null);
  const [ready, setReady] = useState(false);
  const initial = useRef(center ?? markers[0] ?? { lat: 17.385, lng: 78.4867 });
  const line = useMemo(() => (polyline ? decodePolyline(polyline).map((p) => [Number(p.lng.toFixed(5)), Number(p.lat.toFixed(5))]) : []), [polyline]);
  const state = JSON.stringify({ markers, line, fit, center: fit ? null : center });
  useEffect(() => {
    if (ready) ref.current?.injectJavaScript(`update(${state});true;`);
  }, [ready, state]);
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: colors.surfaceContainer }, style]}>
      <WebView
        ref={ref}
        originWhitelist={['*']}
        source={{ html: HTML }}
        injectedJavaScript={`init(${JSON.stringify(initial.current)},${zoom});true;`}
        onMessage={(e: { nativeEvent: { data: string } }) => {
          try {
            const m = JSON.parse(e.nativeEvent.data);
            if (m.type === 'ready') setReady(true);
            if (m.type === 'tap') onTap?.({ lat: m.lat, lng: m.lng });
          } catch { /* ignore */ }
        }}
        javaScriptEnabled
        scrollEnabled={false}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    </View>
  );
}
