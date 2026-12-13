import { db, type Db } from '../db';
import { pushSender, type PushMessage } from '../ports';

export async function audit(d: Db, a: { actorType: 'admin' | 'user' | 'system'; actorId?: string | null; action: string; entity: string; entityId?: string | null; before?: unknown; after?: unknown }) {
  await d`insert into audit_log (actor_type, actor_id, action, entity, entity_id, before, after)
          values (${a.actorType}, ${a.actorId ?? null}, ${a.action}, ${a.entity}, ${a.entityId ?? null}, ${a.before === undefined ? null : d.json(a.before as never)}, ${a.after === undefined ? null : d.json(a.after as never)})`;
}

/**
 * In-app notification + push. Push failures never break the request.
 * Notification text is built server-side in the user's language from `messages` (en/te/hi).
 */
export async function notify(userId: string, kind: string, msg: { title: string; body: string }, data: Record<string, unknown> = {}, opts: { priority?: 'high' } = {}) {
  try {
    await db()`insert into notifications (user_id, kind, title, body, data) values (${userId}, ${kind}, ${msg.title}, ${msg.body}, ${db().json(data as never)})`;
    const tokens = await db()`select token from push_tokens where user_id = ${userId}`;
    if (tokens.length) {
      const msgs: PushMessage[] = tokens.map((t) => ({ to: t.token as string, title: msg.title, body: msg.body, data: { kind, ...data }, priority: opts.priority ?? 'default' }));
      await pushSender().send(msgs);
    }
  } catch (err) {
    console.warn('[notify] failed', (err as Error).message);
  }
}

/** Short notification texts in three languages. Kept here so pushes arrive in the user's language. */
const M = {
  ride_assigned: { en: ['Driver on the way', '{driver} is coming in a {vehicle}. Share your PIN only after you sit in the vehicle.'], te: ['డ్రైవర్ వస్తున్నారు', '{driver} {vehicle}లో వస్తున్నారు. వాహనంలో కూర్చున్న తర్వాతే మీ PIN చెప్పండి.'], hi: ['ड्राइवर आ रहे हैं', '{driver} {vehicle} में आ रहे हैं। गाड़ी में बैठने के बाद ही अपना PIN बताएँ।'] },
  ride_arrived: { en: ['Your driver has arrived', 'Meet your driver at the pickup point.'], te: ['మీ డ్రైవర్ వచ్చారు', 'పికప్ పాయింట్ వద్ద మీ డ్రైవర్‌ను కలవండి.'], hi: ['आपके ड्राइवर पहुँच गए हैं', 'पिकअप पॉइंट पर अपने ड्राइवर से मिलें।'] },
  ride_completed: { en: ['Trip completed', 'Please pay {amount} to your driver and rate your ride.'], te: ['ప్రయాణం పూర్తయింది', 'దయచేసి మీ డ్రైవర్‌కు {amount} చెల్లించి, రేటింగ్ ఇవ్వండి.'], hi: ['यात्रा पूरी हुई', 'कृपया ड्राइवर को {amount} दें और यात्रा को रेट करें।'] },
  ride_no_drivers: { en: ['No drivers nearby', 'We could not find a driver. Please try again in a few minutes.'], te: ['దగ్గరలో డ్రైవర్లు లేరు', 'డ్రైవర్ దొరకలేదు. కొన్ని నిమిషాల తర్వాత మళ్లీ ప్రయత్నించండి.'], hi: ['पास में कोई ड्राइवर नहीं', 'ड्राइवर नहीं मिला। कुछ मिनट बाद फिर कोशिश करें।'] },
  ride_driver_cancelled: { en: ['Driver cancelled', 'We are finding you another driver.'], te: ['డ్రైవర్ రద్దు చేశారు', 'మీకు మరో డ్రైవర్‌ను వెతుకుతున్నాం.'], hi: ['ड्राइवर ने रद्द किया', 'हम आपके लिए दूसरा ड्राइवर ढूँढ रहे हैं।'] },
  ride_offer: { en: ['New ride request', '{vehicle} ride · {fare} · pickup {distance} away'], te: ['కొత్త రైడ్ అభ్యర్థన', '{vehicle} రైడ్ · {fare} · పికప్ {distance} దూరం'], hi: ['नई राइड रिक्वेस्ट', '{vehicle} राइड · {fare} · पिकअप {distance} दूर'] },
  ride_cancelled_by_passenger: { en: ['Ride cancelled', 'The passenger cancelled this ride.'], te: ['రైడ్ రద్దయింది', 'ప్రయాణికుడు ఈ రైడ్‌ను రద్దు చేశారు.'], hi: ['राइड रद्द', 'यात्री ने यह राइड रद्द कर दी।'] },
  kyc_approved: { en: ['You are approved!', 'Welcome to ChaloRide. Go online to start taking rides. You keep 100% of every fare during the beta.'], te: ['మీకు ఆమోదం లభించింది!', 'ChaloRideకు స్వాగతం. రైడ్లు తీసుకోవడానికి ఆన్‌లైన్ అవ్వండి. బీటాలో ప్రతి ఛార్జీ 100% మీదే.'], hi: ['आप स्वीकृत हैं!', 'ChaloRide में आपका स्वागत है। राइड लेने के लिए ऑनलाइन जाएँ। बीटा में हर किराए का 100% आपका।'] },
  kyc_action_required: { en: ['Action needed on your documents', '{reason}'], te: ['మీ పత్రాలపై చర్య అవసరం', '{reason}'], hi: ['दस्तावेज़ों पर कार्रवाई ज़रूरी', '{reason}'] },
  booking_request: { en: ['New seat request', '{name} wants {seats} seat(s) from {from} to {to}.'], te: ['కొత్త సీటు అభ్యర్థన', '{name} {from} నుండి {to} వరకు {seats} సీటు(లు) కావాలి.'], hi: ['नई सीट रिक्वेस्ट', '{name} को {from} से {to} तक {seats} सीट चाहिए।'] },
  booking_confirmed: { en: ['Seat confirmed', 'Your seat from {from} to {to} is confirmed. Your boarding PIN is in the app.'], te: ['సీటు నిర్ధారించబడింది', '{from} నుండి {to} వరకు మీ సీటు నిర్ధారించబడింది. బోర్డింగ్ PIN యాప్‌లో ఉంది.'], hi: ['सीट कन्फ़र्म', '{from} से {to} तक आपकी सीट कन्फ़र्म है। बोर्डिंग PIN ऐप में है।'] },
  booking_declined: { en: ['Seat request declined', 'The driver could not take this booking. Try another ride.'], te: ['సీటు అభ్యర్థన తిరస్కరించబడింది', 'డ్రైవర్ ఈ బుకింగ్ తీసుకోలేరు. మరో రైడ్ ప్రయత్నించండి.'], hi: ['सीट रिक्वेस्ट अस्वीकार', 'ड्राइवर यह बुकिंग नहीं ले सके। कोई और राइड देखें।'] },
  trip_cancelled: { en: ['Trip cancelled', 'Your outstation trip on {date} was cancelled by the driver.'], te: ['ప్రయాణం రద్దయింది', '{date} నాటి మీ ఔట్‌స్టేషన్ ప్రయాణాన్ని డ్రైవర్ రద్దు చేశారు.'], hi: ['यात्रा रद्द', '{date} की आपकी आउटस्टेशन यात्रा ड्राइवर ने रद्द कर दी।'] },
  chat_message: { en: ['New message', '{body}'], te: ['కొత్త సందేశం', '{body}'], hi: ['नया संदेश', '{body}'] },
  ticket_reply: { en: ['Support replied', 'We replied to your request {code}.'], te: ['సపోర్ట్ స్పందించింది', 'మీ అభ్యర్థన {code}కు స్పందించాం.'], hi: ['सपोर्ट का जवाब', 'आपके अनुरोध {code} का जवाब दिया गया है।'] },
} as const;
export type MsgKey = keyof typeof M;

export async function message(userId: string, key: MsgKey, vars: Record<string, string | number> = {}): Promise<{ title: string; body: string }> {
  const [u] = await db()`select language from users where id = ${userId}`;
  const lang = (u?.language as 'en' | 'te' | 'hi' | undefined) ?? 'en';
  const [title, body] = M[key][lang];
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  return { title: fill(title), body: fill(body) };
}

export async function notifyKey(userId: string, key: MsgKey, vars: Record<string, string | number> = {}, data: Record<string, unknown> = {}, opts: { priority?: 'high' } = {}) {
  await notify(userId, key, await message(userId, key, vars), data, opts);
}
