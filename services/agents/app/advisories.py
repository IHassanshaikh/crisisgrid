"""Hazard-specific public advisory templates.

English, Urdu and Hindi texts are fixed templates (no AI), so the safety advice
is always the same vetted wording. Regional languages are machine-translated
from the English text by the AI model when available, then checked: they must
keep the emergency phone numbers. If translation fails, that language is left
out and the reason is shown. All translations must be checked by a native
speaker before release.
"""
from __future__ import annotations

LANGUAGES: dict[str, dict[str, str]] = {
    'en': {'name': 'English', 'dir': 'ltr'},
    'ur': {'name': 'Urdu', 'dir': 'rtl'},
    'sd': {'name': 'Sindhi', 'dir': 'rtl'},
    'pa': {'name': 'Punjabi (Shahmukhi)', 'dir': 'rtl'},
    'ps': {'name': 'Pashto', 'dir': 'rtl'},
    'hi': {'name': 'Hindi', 'dir': 'ltr'},
    'or': {'name': 'Odia', 'dir': 'ltr'},
    'gu': {'name': 'Gujarati', 'dir': 'ltr'},
    'mr': {'name': 'Marathi', 'dir': 'ltr'},
    'ta': {'name': 'Tamil', 'dir': 'ltr'},
    'te': {'name': 'Telugu', 'dir': 'ltr'},
    'bn': {'name': 'Bengali', 'dir': 'ltr'},
}

BASE_LANGUAGES = {'PK': ['en', 'ur'], 'IN': ['en', 'hi']}
REGIONAL_LANGUAGE = {
    'PK': {'Sindh': 'sd', 'Punjab': 'pa', 'KP': 'ps', 'Khyber Pakhtunkhwa': 'ps'},
    'IN': {
        'Odisha': 'or', 'Gujarat': 'gu', 'Maharashtra': 'mr', 'Tamil Nadu': 'ta',
        'Telangana': 'te', 'Andhra Pradesh': 'te', 'West Bengal': 'bn',
    },
}

HELPLINES = {
    'PK': {'en': 'Rescue 1122 or Edhi 115', 'ur': 'ریسکیو 1122 یا ایدھی 115', 'digits': ['1122', '115']},
    'IN': {'en': '112, or 108 for an ambulance', 'hi': '112, या एम्बुलेंस के लिए 108', 'digits': ['112', '108']},
}

DRILL_PREFIX = {
    'en': '[DRILL — NOT A REAL ALERT] ',
    'ur': '[مشق — یہ حقیقی الرٹ نہیں] ',
    'hi': '[अभ्यास — यह वास्तविक अलर्ट नहीं] ',
    'default': '[DRILL] ',
}

NO_PLACE = {
    'en': 'the nearest government centre',
    'ur': 'قریبی سرکاری مرکز',
    'hi': 'निकटतम सरकारी केंद्र',
}

TEMPLATES: dict[str, dict[str, str]] = {
    'heatwave': {
        'en': 'Extreme heat in {area}. Drink water often, stay out of the sun from 11am to 4pm, and check on older people and children. Signs of heatstroke: confusion, hot dry skin, fainting. Call {helpline} at once. Cooling centres: {places}.',
        'ur': '{area} میں شدید گرمی ہے۔ بار بار پانی پئیں، صبح 11 سے شام 4 بجے تک دھوپ سے بچیں، اور بزرگوں اور بچوں کا خیال رکھیں۔ ہیٹ اسٹروک کی علامات: الجھن، گرم اور خشک جلد، بے ہوشی۔ فوراً {helpline} پر کال کریں۔ کولنگ سینٹر: {places}۔',
        'hi': '{area} में भीषण गर्मी है। बार-बार पानी पिएँ, सुबह 11 से शाम 4 बजे तक धूप से बचें, और बुज़ुर्गों व बच्चों का ध्यान रखें। लू के लक्षण: भ्रम, गर्म और सूखी त्वचा, बेहोशी। तुरंत {helpline} पर कॉल करें। कूलिंग केंद्र: {places}।',
    },
    'flood': {
        'en': 'Flood danger in {area}. Move to higher ground or a relief camp now: {places}. Do not walk or drive through flood water. Switch off electricity if water enters your home. Boil or treat drinking water. Emergency: {helpline}.',
        'ur': '{area} میں سیلاب کا خطرہ ہے۔ ابھی اونچی جگہ یا ریلیف کیمپ منتقل ہوں: {places}۔ سیلابی پانی میں پیدل نہ چلیں اور گاڑی نہ چلائیں۔ گھر میں پانی آئے تو بجلی بند کر دیں۔ پینے کا پانی ابال کر استعمال کریں۔ ایمرجنسی: {helpline}۔',
        'hi': '{area} में बाढ़ का खतरा है। अभी ऊँचे स्थान या राहत शिविर में जाएँ: {places}। बाढ़ के पानी में पैदल न चलें और वाहन न चलाएँ। घर में पानी आए तो बिजली बंद कर दें। पीने का पानी उबालकर पिएँ। आपातकाल: {helpline}।',
    },
    'cyclone': {
        'en': 'Cyclone warning for {area}. Go to a cyclone shelter before the wind rises: {places}. Fishing boats must stay ashore. Keep a torch, water, medicines and documents ready. Stay inside until officials say it is safe. Emergency: {helpline}.',
        'ur': '{area} کے لیے سمندری طوفان کی وارننگ۔ تیز ہوا شروع ہونے سے پہلے پناہ گاہ پہنچیں: {places}۔ ماہی گیر کشتیاں سمندر میں نہ جائیں۔ ٹارچ، پانی، دوائیں اور کاغذات تیار رکھیں۔ حکام کے کہنے تک اندر رہیں۔ ایمرجنسی: {helpline}۔',
        'hi': '{area} के लिए चक्रवात की चेतावनी। तेज़ हवा शुरू होने से पहले चक्रवात आश्रय में पहुँचें: {places}। मछली पकड़ने वाली नावें किनारे पर रहें। टॉर्च, पानी, दवाइयाँ और दस्तावेज़ तैयार रखें। अधिकारियों के कहने तक अंदर रहें। आपातकाल: {helpline}।',
    },
    'earthquake': {
        'en': 'Earthquake in {area}. Expect aftershocks. Stay out of damaged buildings. If shaking starts: drop, cover and hold on. Do not use lifts. Report trapped people to {helpline}. Medical help: {places}.',
        'ur': '{area} میں زلزلہ آیا ہے۔ آفٹر شاکس آ سکتے ہیں۔ تباہ شدہ عمارتوں سے دور رہیں۔ جھٹکے شروع ہوں تو جھکیں، کسی مضبوط چیز کے نیچے چھپیں اور اسے پکڑے رہیں۔ لفٹ استعمال نہ کریں۔ ملبے میں پھنسے لوگوں کی اطلاع {helpline} پر دیں۔ طبی مدد: {places}۔',
        'hi': '{area} में भूकंप आया है। झटके फिर आ सकते हैं। क्षतिग्रस्त इमारतों से दूर रहें। झटके शुरू हों तो झुकें, किसी मज़बूत चीज़ के नीचे छिपें और उसे पकड़े रहें। लिफ़्ट का उपयोग न करें। फँसे लोगों की सूचना {helpline} पर दें। चिकित्सा सहायता: {places}।',
    },
    'drought': {
        'en': 'Water shortage in {area}. Use water only for drinking, cooking and hygiene. Collect safe water from: {places}. Keep stored water covered and clean. Watch children, older people and livestock for signs of dehydration. Help: {helpline}.',
        'ur': '{area} میں پانی کی قلت ہے۔ پانی صرف پینے، کھانا پکانے اور صفائی کے لیے استعمال کریں۔ صاف پانی یہاں سے لیں: {places}۔ ذخیرہ شدہ پانی ڈھانپ کر صاف رکھیں۔ بچوں، بزرگوں اور مویشیوں میں پانی کی کمی کی علامات پر نظر رکھیں۔ مدد: {helpline}۔',
        'hi': '{area} में पानी की कमी है। पानी केवल पीने, खाना पकाने और साफ़-सफ़ाई के लिए इस्तेमाल करें। सुरक्षित पानी यहाँ से लें: {places}। जमा पानी ढककर और साफ़ रखें। बच्चों, बुज़ुर्गों और पशुओं में पानी की कमी के लक्षणों पर ध्यान दें। सहायता: {helpline}।',
    },
}


def languages_for(country_code: str, admin_level_1: str) -> list[str]:
    langs = list(BASE_LANGUAGES[country_code])
    regional = REGIONAL_LANGUAGE.get(country_code, {}).get(admin_level_1)
    if regional and regional not in langs:
        langs.append(regional)
    return langs


def render(hazard_type: str, lang: str, country_code: str, area: str, places: list[str]) -> str:
    template = TEMPLATES[hazard_type][lang]
    helpline = HELPLINES[country_code].get(lang) or HELPLINES[country_code]['en']
    place_text = ', '.join(places) if places else NO_PLACE.get(lang, NO_PLACE['en'])
    prefix = DRILL_PREFIX.get(lang, DRILL_PREFIX['default'])
    return prefix + template.format(area=area, helpline=helpline, places=place_text)
