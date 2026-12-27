import type { ReplyKey } from "./types.js";
import { EXTRA } from "./templates_extra.js";

// English is the source of truth and is required for every key.
// hinglish / hi / ta are hand-written overrides. Any other language is
// produced by translate.ts from the English text.
export const T: Record<string, Record<string, string>> = {
  opening_unreachable: {
    en: "Hi, this is Dellivery. We tried to deliver your order {awb} but couldn't reach you. When should we try again? (e.g. tomorrow evening)",
    hinglish: "Hi, yeh Dellivery hai. Humne aapka order {awb} deliver karne ki koshish ki par aapse baat nahi ho paayi. Dobara delivery kab karein? (jaise kal shaam)",
    hi: "नमस्ते, यह Dellivery है। हमने आपका ऑर्डर {awb} डिलीवर करने की कोशिश की, पर आपसे संपर्क नहीं हो पाया। दोबारा डिलीवरी कब करें? (जैसे कल शाम)",
    ta: "வணக்கம், இது Dellivery. உங்கள் ஆர்டர் {awb} டெலிவரி செய்ய முயன்றோம், ஆனால் உங்களைத் தொடர்பு கொள்ள முடியவில்லை. எப்போது மீண்டும் டெலிவரி செய்யலாம்? (எ.கா. நாளை மாலை)",
  },
  ask_slot: {
    en: "Sorry, I didn't catch a date. Which day and time suits you? (e.g. tomorrow morning)",
    hinglish: "Sorry, mujhe date samajh nahi aayi. Kaunsa din aur time theek rahega? (jaise kal subah)",
    hi: "माफ़ कीजिए, तारीख़ समझ नहीं आई। कौन सा दिन और समय ठीक रहेगा? (जैसे कल सुबह)",
    ta: "மன்னிக்கவும், தேதி புரியவில்லை. எந்த நாள், எந்த நேரம் வசதியாக இருக்கும்? (எ.கா. நாளை காலை)",
  },
  ask_window: {
    en: "Which time suits you on {date}: morning, afternoon or evening?",
    hinglish: "{date} ko kaunsa time theek rahega: subah, dopahar ya shaam?",
    hi: "{date} को कौन सा समय ठीक रहेगा: सुबह, दोपहर या शाम?",
    ta: "{date} அன்று எந்த நேரம் வசதி: காலை, மதியம் அல்லது மாலை?",
  },
  slot_range: {
    en: "We can only re-attempt on these days: {dates} (not Sunday). Which one suits you?",
    hinglish: "Hum sirf in dinon par dobara try kar sakte hain: {dates} (Sunday nahi). Kaunsa din theek rahega?",
    hi: "हम केवल इन दिनों पर दोबारा कोशिश कर सकते हैं: {dates} (रविवार नहीं)। कौन सा दिन ठीक रहेगा?",
    ta: "இந்த நாட்களில் மட்டுமே மீண்டும் முயற்சிக்க முடியும்: {dates} (ஞாயிறு இல்லை). எது வசதி?",
  },
  confirm_slot: {
    en: "Got it: we'll re-attempt on {slot}. Reply YES to confirm.",
    hinglish: "Theek hai, hum {slot} ko dobara delivery try karenge. Confirm karne ke liye YES likhein.",
    hi: "ठीक है, हम {slot} को दोबारा डिलीवरी की कोशिश करेंगे। पक्का करने के लिए YES लिखें।",
    ta: "சரி, {slot} அன்று மீண்டும் டெலிவரி முயற்சி செய்கிறோம். உறுதிப்படுத்த YES என்று பதிலளிக்கவும்.",
  },
  done_slot: {
    en: "Confirmed. Delivery is scheduled for {slot}. Thank you!",
    hinglish: "Confirm ho gaya. Delivery {slot} ko hogi. Shukriya!",
    hi: "पक्का हो गया। {slot} को डिलीवरी होगी। धन्यवाद!",
    ta: "உறுதியாகிவிட்டது. {slot} அன்று டெலிவரி செய்யப்படும். நன்றி!",
  },
  reminder: {
    en: "Reminder about your order {awb}: when would you like us to deliver?",
    hinglish: "Aapke order {awb} ka reminder: delivery kab karein?",
    hi: "आपके ऑर्डर {awb} की याद दिलाना चाहते थे: डिलीवरी कब करें?",
    ta: "உங்கள் ஆர்டர் {awb} பற்றிய நினைவூட்டல்: டெலிவரி எப்போது செய்யலாம்?",
  },
  optout_ack: {
    en: "Understood. We won't message you again.",
    hinglish: "Theek hai, ab hum aapko message nahi bhejenge.",
    hi: "ठीक है, अब हम आपको संदेश नहीं भेजेंगे।",
    ta: "சரி, இனி உங்களுக்கு செய்தி அனுப்ப மாட்டோம்.",
  },
  cannot_promise: {
    en: "I can't promise refunds or discounts here. Our support team will contact you about that.",
    hinglish: "Refund ya discount ke baare mein main yahan koi vaada nahi kar sakta. Hamari support team aapse contact karegi.",
    hi: "रिफंड या डिस्काउंट के बारे में मैं यहाँ कोई वादा नहीं कर सकता। हमारी सपोर्ट टीम आपसे संपर्क करेगी।",
    ta: "பணத்தைத் திரும்பத் தருதல் அல்லது தள்ளுபடி பற்றி இங்கே உறுதி கூற முடியாது. எங்கள் ஆதரவுக் குழு உங்களைத் தொடர்பு கொள்ளும்.",
  },
  close_polite: {
    en: "No problem, thanks for letting us know. Take care!",
    hinglish: "Koi baat nahi, bataane ke liye shukriya. Dhyan rakhein!",
    hi: "कोई बात नहीं, बताने के लिए धन्यवाद। ध्यान रखिए!",
    ta: "பரவாயில்லை, தெரிவித்ததற்கு நன்றி. கவனமாக இருங்கள்!",
  },
  handoff: {
    en: "Thanks. Our team will look into this and get back to you shortly.",
    hinglish: "Shukriya. Hamari team ise check karke jaldi aapse contact karegi.",
    hi: "धन्यवाद। हमारी टीम इसे देखकर जल्द ही आपसे संपर्क करेगी।",
    ta: "நன்றி. எங்கள் குழு இதைப் பார்த்து விரைவில் உங்களைத் தொடர்பு கொள்ளும்.",
  },
    opening_future: { en: "Hi, this is Dellivery. You asked for a later delivery of order {awb}. Which day and time suits you? (We can schedule up to 3 days ahead, not Sunday.)" },
  opening_cod: { en: "Hi, this is Dellivery. We tried to deliver order {awb} but cash on delivery wasn't ready. You can choose a new delivery day, or reply PREPAID to pay online instead." },
  opening_refused: { en: "Hi, this is Dellivery. Delivery of order {awb} was refused. If something went wrong, tell us a day (up to 3 days ahead, not Sunday) and we'll try again. If you don't want the order, just tell us." },
  opening_address: { en: "Hi, this is Dellivery. We couldn't deliver order {awb} because of a problem with the address. Please send the correct full address with the pincode." },
  confirm_prepaid: { en: "Switch this order to prepaid? Reply YES to confirm." },
  done_prepaid: { en: "Done, your order is now prepaid. Payment link: {link}" },
  done_prepaid_nolink: { en: "Done, your order is now marked prepaid." },
  ask_address: { en: "Please send your full delivery address, including the pincode." },
  ask_pincode: { en: "Thanks. What is the 6-digit pincode?" },
  ask_landmark: { en: "Thanks. Is there a nearby landmark that will help the courier find you?" },
  pincode_unserviceable: { en: "Sorry, we can't deliver to that pincode. Please check it and send the correct pincode." },
  confirm_address: { en: "Please confirm your new address: {address}. Reply YES to confirm." },
  done_address: { en: "Thank you, your address has been updated." },
  reminder_address: { en: "Reminder about order {awb}: please send your correct delivery address with the pincode." },
};

const fill = (s: string, params: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (_, k) => params[k] ?? "");

export const hasNative = (key: ReplyKey, lang: string) => Boolean(T[key][lang]);

// Synchronous render: hand-written text if we have it, otherwise English.
export function render(key: ReplyKey, lang: string, params: Record<string, string> = {}) {
  return fill(T[key][lang] ?? T[key].en, params);
}
export { fill };


for (const [k, v] of Object.entries(EXTRA)) (T as any)[k] = { ...((T as any)[k] ?? {}), ...v };