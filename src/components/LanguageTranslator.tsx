"use client";

import { CORE_TRANSLATIONS } from "@/lib/languages";

import { useEffect, useState } from "react";
import { APP_LANGUAGES } from "@/lib/languages";

type Catalog = Record<string, string>;
const catalogs: Record<string, Catalog> = { ...CORE_TRANSLATIONS,
  te: {
    "Choose your language":"మీ భాషను ఎంచుకోండి","Select your preferred language to continue.":"కొనసాగడానికి మీకు నచ్చిన భాషను ఎంచుకోండి.","Search languages":"భాషలను వెతకండి","Search by language name…":"భాష పేరు ద్వారా వెతకండి…","No matching language found.":"సరిపోలే భాష కనబడలేదు.","Continue":"కొనసాగించండి","Save":"సేవ్ చేయండి","Cancel":"రద్దు చేయండి","Back":"వెనక్కి","Loading…":"లోడ్ అవుతోంది…","Loading...":"లోడ్ అవుతోంది…","Search":"వెతకండి","Submit":"సమర్పించండి","Update":"నవీకరించండి","Delete":"తొలగించండి","Edit":"మార్చండి","Close":"మూసివేయండి","Refresh":"రిఫ్రెష్ చేయండి","Yes":"అవును","No":"కాదు","Name":"పేరు","Email":"ఈమెయిల్","Phone":"ఫోన్","Mobile":"మొబైల్","Password":"పాస్‌వర్డ్","Date":"తేదీ","Status":"స్థితి","Actions":"చర్యలు","Details":"వివరాలు","Description":"వివరణ","Amount":"మొత్తం","Total":"మొత్తం","Customer":"కస్టమర్","Customers":"కస్టమర్లు","Product":"వస్తువు","Products":"వస్తువులు","Inventory":"స్టాక్","Billing":"బిల్లింగ్","New Bill":"కొత్త బిల్లు","Current Bill":"ప్రస్తుత బిల్లు","Walk-in Customer":"నేరుగా వచ్చిన కస్టమర్","No customer selected":"కస్టమర్ ఎంచుకోలేదు","Customer (optional)":"కస్టమర్ (ఐచ్ఛికం)","Customer mobile (optional)":"కస్టమర్ మొబైల్ (ఐచ్ఛికం)","Order type":"ఆర్డర్ రకం","Payment method":"చెల్లింపు విధానం","Cash":"నగదు","UPI":"యూపీఐ","Card":"కార్డు","Bank Transfer":"బ్యాంక్ బదిలీ","Other":"ఇతర","Quantity":"పరిమాణం","Price":"ధర","Subtotal":"ఉప మొత్తం","Tax":"పన్ను","Discount":"తగ్గింపు","Grand Total":"మొత్తం బిల్లు","Pay":"చెల్లించండి","Create Bill":"బిల్లు తయారు చేయండి","Print":"ప్రింట్","Download":"డౌన్‌లోడ్","Reports":"నివేదికలు","Purchases":"కొనుగోళ్లు","Expenses":"ఖర్చులు","Customer Dues":"కస్టమర్ బాకీలు","Bill History":"బిల్లుల చరిత్ర","Cash Closing":"క్యాష్ క్లోజింగ్","Staff":"సిబ్బంది","Admin Dashboard":"అడ్మిన్ డ్యాష్‌బోర్డ్","Activity History":"కార్యకలాపాల చరిత్ర","Security Center":"భద్రతా కేంద్రం","Module Settings · ON/OFF":"మాడ్యూల్ సెట్టింగ్స్ · ON/OFF","Add Product":"వస్తువును జోడించండి","Add Customer":"కస్టమర్‌ను జోడించండి","Add Staff":"సిబ్బందిని జోడించండి","Select":"ఎంచుకోండి","Select date":"తేదీ ఎంచుకోండి","From date":"ప్రారంభ తేదీ","To date":"ముగింపు తేదీ","No records found.":"రికార్డులు కనబడలేదు.","Something went wrong.":"ఏదో సమస్య వచ్చింది.","Try again":"మళ్లీ ప్రయత్నించండి","Success":"విజయవంతం","Error":"లోపం","Required":"తప్పనిసరి","Optional":"ఐచ్ఛికం","Are you sure?":"మీకు ఖచ్చితంగా తెలుసా?","Logout":"లాగ్ అవుట్","Log in":"లాగిన్","Sign in":"సైన్ ఇన్","Email or mobile number":"ఈమెయిల్ లేదా మొబైల్ నంబర్","Enter password":"పాస్‌వర్డ్ నమోదు చేయండి","Recent bills":"ఇటీవలి బిల్లులు","Inventory items":"స్టాక్ వస్తువులు","Sales shown":"చూపిన అమ్మకాలు","Search product or SKU":"వస్తువు లేదా SKU వెతకండి","Send this bill/receipt on WhatsApp":"ఈ బిల్లు/రసీదును WhatsApp‌లో పంపండి"
  },
  hi: {
    "Choose your language":"अपनी भाषा चुनें","Select your preferred language to continue.":"जारी रखने के लिए अपनी पसंदीदा भाषा चुनें।","Search languages":"भाषाएँ खोजें","Search by language name…":"भाषा के नाम से खोजें…","No matching language found.":"कोई मिलती-जुलती भाषा नहीं मिली।","Continue":"जारी रखें","Save":"सहेजें","Cancel":"रद्द करें","Back":"वापस","Loading…":"लोड हो रहा है…","Loading...":"लोड हो रहा है…","Search":"खोजें","Submit":"जमा करें","Update":"अपडेट करें","Delete":"हटाएँ","Edit":"संपादित करें","Close":"बंद करें","Refresh":"रीफ़्रेश करें","Yes":"हाँ","No":"नहीं","Name":"नाम","Email":"ईमेल","Phone":"फ़ोन","Mobile":"मोबाइल","Password":"पासवर्ड","Date":"तारीख","Status":"स्थिति","Actions":"कार्रवाई","Details":"विवरण","Description":"विवरण","Amount":"राशि","Total":"कुल","Customer":"ग्राहक","Customers":"ग्राहक","Product":"उत्पाद","Products":"उत्पाद","Inventory":"इन्वेंटरी","Billing":"बिलिंग","New Bill":"नया बिल","Current Bill":"वर्तमान बिल","Walk-in Customer":"सीधे आने वाला ग्राहक","No customer selected":"कोई ग्राहक नहीं चुना गया","Customer (optional)":"ग्राहक (वैकल्पिक)","Customer mobile (optional)":"ग्राहक मोबाइल (वैकल्पिक)","Order type":"ऑर्डर प्रकार","Payment method":"भुगतान का तरीका","Cash":"नकद","UPI":"UPI","Card":"कार्ड","Bank Transfer":"बैंक ट्रांसफ़र","Other":"अन्य","Quantity":"मात्रा","Price":"कीमत","Subtotal":"उप-कुल","Tax":"कर","Discount":"छूट","Grand Total":"कुल राशि","Pay":"भुगतान करें","Create Bill":"बिल बनाएँ","Print":"प्रिंट","Download":"डाउनलोड","Reports":"रिपोर्ट","Purchases":"खरीदारी","Expenses":"खर्च","Customer Dues":"ग्राहक बकाया","Bill History":"बिल इतिहास","Cash Closing":"कैश क्लोज़िंग","Staff":"कर्मचारी","Admin Dashboard":"एडमिन डैशबोर्ड","Activity History":"गतिविधि इतिहास","Security Center":"सुरक्षा केंद्र","Module Settings · ON/OFF":"मॉड्यूल सेटिंग · ON/OFF","Add Product":"उत्पाद जोड़ें","Add Customer":"ग्राहक जोड़ें","Add Staff":"कर्मचारी जोड़ें","Select":"चुनें","Select date":"तारीख चुनें","From date":"इस तारीख से","To date":"इस तारीख तक","No records found.":"कोई रिकॉर्ड नहीं मिला।","Something went wrong.":"कुछ गड़बड़ हुई।","Try again":"फिर कोशिश करें","Success":"सफल","Error":"त्रुटि","Required":"ज़रूरी","Optional":"वैकल्पिक","Are you sure?":"क्या आप निश्चित हैं?","Logout":"लॉग आउट","Log in":"लॉग इन","Sign in":"साइन इन","Email or mobile number":"ईमेल या मोबाइल नंबर","Enter password":"पासवर्ड दर्ज करें","Recent bills":"हाल के बिल","Inventory items":"इन्वेंटरी आइटम","Sales shown":"दिखाई गई बिक्री","Search product or SKU":"उत्पाद या SKU खोजें","Send this bill/receipt on WhatsApp":"यह बिल/रसीद WhatsApp पर भेजें"
  },
  ta: {
    "Choose your language":"உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்","Select your preferred language to continue.":"தொடர உங்களுக்கு விருப்பமான மொழியைத் தேர்ந்தெடுக்கவும்.","Search languages":"மொழிகளைத் தேடுங்கள்","Search by language name…":"மொழிப் பெயரால் தேடுங்கள்…","No matching language found.":"பொருந்தும் மொழி இல்லை.","Continue":"தொடரவும்","Save":"சேமிக்கவும்","Cancel":"ரத்து செய்யவும்","Back":"பின்னால்","Loading…":"ஏற்றப்படுகிறது…","Loading...":"ஏற்றப்படுகிறது…","Search":"தேடுங்கள்","Submit":"சமர்ப்பிக்கவும்","Update":"புதுப்பிக்கவும்","Delete":"நீக்கவும்","Edit":"திருத்தவும்","Close":"மூடவும்","Refresh":"புதுப்பிக்கவும்","Yes":"ஆம்","No":"இல்லை","Name":"பெயர்","Email":"மின்னஞ்சல்","Phone":"தொலைபேசி","Mobile":"கைபேசி","Password":"கடவுச்சொல்","Date":"தேதி","Status":"நிலை","Actions":"செயல்கள்","Details":"விவரங்கள்","Description":"விளக்கம்","Amount":"தொகை","Total":"மொத்தம்","Customer":"வாடிக்கையாளர்","Customers":"வாடிக்கையாளர்கள்","Product":"பொருள்","Products":"பொருட்கள்","Inventory":"சரக்கு","Billing":"பில்லிங்","New Bill":"புதிய பில்","Current Bill":"தற்போதைய பில்","Walk-in Customer":"நேரடி வாடிக்கையாளர்","No customer selected":"வாடிக்கையாளர் தேர்ந்தெடுக்கப்படவில்லை","Customer (optional)":"வாடிக்கையாளர் (விருப்பம்)","Customer mobile (optional)":"வாடிக்கையாளர் கைபேசி (விருப்பம்)","Order type":"ஆர்டர் வகை","Payment method":"கட்டண முறை","Cash":"பணம்","UPI":"UPI","Card":"அட்டை","Bank Transfer":"வங்கி பரிமாற்றம்","Other":"மற்றவை","Quantity":"அளவு","Price":"விலை","Subtotal":"கூட்டுத்தொகை","Tax":"வரி","Discount":"தள்ளுபடி","Grand Total":"மொத்தத் தொகை","Pay":"செலுத்தவும்","Create Bill":"பில் உருவாக்கவும்","Print":"அச்சிடவும்","Download":"பதிவிறக்கவும்","Reports":"அறிக்கைகள்","Purchases":"கொள்முதல்","Expenses":"செலவுகள்","Customer Dues":"வாடிக்கையாளர் நிலுவை","Bill History":"பில் வரலாறு","Cash Closing":"பண முடிப்பு","Staff":"பணியாளர்கள்","Admin Dashboard":"நிர்வாக டாஷ்போர்டு","Activity History":"செயல்பாட்டு வரலாறு","Security Center":"பாதுகாப்பு மையம்","Add Product":"பொருள் சேர்க்கவும்","Add Customer":"வாடிக்கையாளர் சேர்க்கவும்","Add Staff":"பணியாளர் சேர்க்கவும்","Select":"தேர்ந்தெடுக்கவும்","Select date":"தேதியைத் தேர்ந்தெடுக்கவும்","From date":"தொடக்க தேதி","To date":"முடிவு தேதி","No records found.":"பதிவுகள் எதுவும் இல்லை.","Something went wrong.":"ஏதோ தவறு ஏற்பட்டது.","Try again":"மீண்டும் முயற்சிக்கவும்","Success":"வெற்றி","Error":"பிழை","Required":"கட்டாயம்","Optional":"விருப்பம்","Are you sure?":"நிச்சயமாகவா?","Logout":"வெளியேறு","Log in":"உள்நுழை","Sign in":"உள்நுழை","Enter password":"கடவுச்சொல்லை உள்ளிடவும்","Recent bills":"சமீபத்திய பில்கள்","Inventory items":"சரக்கு பொருட்கள்","Sales shown":"காட்டப்பட்ட விற்பனை","Search product or SKU":"பொருள் அல்லது SKU தேடுங்கள்","Send this bill/receipt on WhatsApp":"இந்த பில்/ரசீதை WhatsApp-ல் அனுப்பவும்"
  },
  kn: {
    "Choose your language":"ನಿಮ್ಮ ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ","Select your preferred language to continue.":"ಮುಂದುವರಿಯಲು ನಿಮ್ಮ ಇಷ್ಟದ ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.","Search languages":"ಭಾಷೆಗಳನ್ನು ಹುಡುಕಿ","Search by language name…":"ಭಾಷೆಯ ಹೆಸರಿನಿಂದ ಹುಡುಕಿ…","No matching language found.":"ಹೊಂದುವ ಭಾಷೆ ಕಂಡುಬಂದಿಲ್ಲ.","Continue":"ಮುಂದುವರಿಸಿ","Save":"ಉಳಿಸಿ","Cancel":"ರದ್ದುಮಾಡಿ","Back":"ಹಿಂದಕ್ಕೆ","Loading…":"ಲೋಡ್ ಆಗುತ್ತಿದೆ…","Loading...":"ಲೋಡ್ ಆಗುತ್ತಿದೆ…","Search":"ಹುಡುಕಿ","Submit":"ಸಲ್ಲಿಸಿ","Update":"ನವೀಕರಿಸಿ","Delete":"ಅಳಿಸಿ","Edit":"ತಿದ್ದು","Close":"ಮುಚ್ಚಿ","Refresh":"ಮರುಲೋಡ್","Yes":"ಹೌದು","No":"ಇಲ್ಲ","Name":"ಹೆಸರು","Email":"ಇಮೇಲ್","Phone":"ಫೋನ್","Mobile":"ಮೊಬೈಲ್","Password":"ಪಾಸ್‌ವರ್ಡ್","Date":"ದಿನಾಂಕ","Status":"ಸ್ಥಿತಿ","Actions":"ಕ್ರಿಯೆಗಳು","Details":"ವಿವರಗಳು","Description":"ವಿವರಣೆ","Amount":"ಮೊತ್ತ","Total":"ಒಟ್ಟು","Customer":"ಗ್ರಾಹಕ","Customers":"ಗ್ರಾಹಕರು","Product":"ಉತ್ಪನ್ನ","Products":"ಉತ್ಪನ್ನಗಳು","Inventory":"ದಾಸ್ತಾನು","Billing":"ಬಿಲ್ಲಿಂಗ್","New Bill":"ಹೊಸ ಬಿಲ್","Current Bill":"ಪ್ರಸ್ತುತ ಬಿಲ್","Walk-in Customer":"ನೇರವಾಗಿ ಬಂದ ಗ್ರಾಹಕ","No customer selected":"ಯಾವ ಗ್ರಾಹಕರನ್ನೂ ಆಯ್ಕೆಮಾಡಿಲ್ಲ","Customer (optional)":"ಗ್ರಾಹಕ (ಐಚ್ಛಿಕ)","Customer mobile (optional)":"ಗ್ರಾಹಕರ ಮೊಬೈಲ್ (ಐಚ್ಛಿಕ)","Order type":"ಆರ್ಡರ್ ಪ್ರಕಾರ","Payment method":"ಪಾವತಿ ವಿಧಾನ","Cash":"ನಗದು","UPI":"UPI","Card":"ಕಾರ್ಡ್","Bank Transfer":"ಬ್ಯಾಂಕ್ ವರ್ಗಾವಣೆ","Other":"ಇತರೆ","Quantity":"ಪ್ರಮಾಣ","Price":"ಬೆಲೆ","Subtotal":"ಉಪಮೊತ್ತ","Tax":"ತೆರಿಗೆ","Discount":"ರಿಯಾಯಿತಿ","Grand Total":"ಒಟ್ಟು ಮೊತ್ತ","Pay":"ಪಾವತಿಸಿ","Create Bill":"ಬಿಲ್ ರಚಿಸಿ","Print":"ಮುದ್ರಿಸಿ","Download":"ಡೌನ್‌ಲೋಡ್","Reports":"ವರದಿಗಳು","Purchases":"ಖರೀದಿಗಳು","Expenses":"ವೆಚ್ಚಗಳು","Customer Dues":"ಗ್ರಾಹಕರ ಬಾಕಿ","Bill History":"ಬಿಲ್ ಇತಿಹಾಸ","Cash Closing":"ನಗದು ಮುಕ್ತಾಯ","Staff":"ಸಿಬ್ಬಂದಿ","Admin Dashboard":"ನಿರ್ವಾಹಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್","Activity History":"ಚಟುವಟಿಕೆ ಇತಿಹಾಸ","Security Center":"ಭದ್ರತಾ ಕೇಂದ್ರ","Add Product":"ಉತ್ಪನ್ನ ಸೇರಿಸಿ","Add Customer":"ಗ್ರಾಹಕರನ್ನು ಸೇರಿಸಿ","Add Staff":"ಸಿಬ್ಬಂದಿ ಸೇರಿಸಿ","Select":"ಆಯ್ಕೆಮಾಡಿ","Select date":"ದಿನಾಂಕ ಆಯ್ಕೆಮಾಡಿ","From date":"ಪ್ರಾರಂಭ ದಿನಾಂಕ","To date":"ಅಂತಿಮ ದಿನಾಂಕ","No records found.":"ಯಾವುದೇ ದಾಖಲೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.","Something went wrong.":"ಏನೋ ತಪ್ಪಾಗಿದೆ.","Try again":"ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ","Success":"ಯಶಸ್ಸು","Error":"ದೋಷ","Required":"ಅಗತ್ಯ","Optional":"ಐಚ್ಛಿಕ","Are you sure?":"ನಿಮಗೆ ಖಚಿತವೇ?","Logout":"ಲಾಗ್ ಔಟ್","Log in":"ಲಾಗಿನ್","Sign in":"ಸೈನ್ ಇನ್","Enter password":"ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ","Recent bills":"ಇತ್ತೀಚಿನ ಬಿಲ್‌ಗಳು","Inventory items":"ದಾಸ್ತಾನು ವಸ್ತುಗಳು","Sales shown":"ತೋರಿಸಿದ ಮಾರಾಟ","Search product or SKU":"ಉತ್ಪನ್ನ ಅಥವಾ SKU ಹುಡುಕಿ","Send this bill/receipt on WhatsApp":"ಈ ಬಿಲ್/ರಸೀದಿಯನ್ನು WhatsApp ನಲ್ಲಿ ಕಳುಹಿಸಿ"
  },
  ml: {
    "Choose your language":"നിങ്ങളുടെ ഭാഷ തിരഞ്ഞെടുക്കുക","Select your preferred language to continue.":"തുടരാൻ ഇഷ്ടമുള്ള ഭാഷ തിരഞ്ഞെടുക്കുക.","Search languages":"ഭാഷകൾ തിരയുക","Search by language name…":"ഭാഷയുടെ പേര് ഉപയോഗിച്ച് തിരയുക…","No matching language found.":"ചേരുന്ന ഭാഷ കണ്ടെത്തിയില്ല.","Continue":"തുടരുക","Save":"സേവ് ചെയ്യുക","Cancel":"റദ്ദാക്കുക","Back":"തിരികെ","Loading…":"ലോഡ് ചെയ്യുന്നു…","Loading...":"ലോഡ് ചെയ്യുന്നു…","Search":"തിരയുക","Submit":"സമർപ്പിക്കുക","Update":"പുതുക്കുക","Delete":"ഇല്ലാതാക്കുക","Edit":"തിരുത്തുക","Close":"അടയ്ക്കുക","Refresh":"പുതുക്കുക","Yes":"അതെ","No":"ഇല്ല","Name":"പേര്","Email":"ഇമെയിൽ","Phone":"ഫോൺ","Mobile":"മൊബൈൽ","Password":"പാസ്‌വേഡ്","Date":"തീയതി","Status":"നില","Actions":"പ്രവർത്തനങ്ങൾ","Details":"വിശദാംശങ്ങൾ","Description":"വിവരണം","Amount":"തുക","Total":"ആകെ","Customer":"ഉപഭോക്താവ്","Customers":"ഉപഭോക്താക്കൾ","Product":"ഉൽപ്പന്നം","Products":"ഉൽപ്പന്നങ്ങൾ","Inventory":"സ്റ്റോക്ക്","Billing":"ബില്ലിംഗ്","New Bill":"പുതിയ ബിൽ","Current Bill":"നിലവിലെ ബിൽ","Walk-in Customer":"നേരിട്ട് വന്ന ഉപഭോക്താവ്","No customer selected":"ഉപഭോക്താവിനെ തിരഞ്ഞെടുത്തിട്ടില്ല","Customer (optional)":"ഉപഭോക്താവ് (ഐച്ഛികം)","Customer mobile (optional)":"ഉപഭോക്തൃ മൊബൈൽ (ഐച്ഛികം)","Order type":"ഓർഡർ തരം","Payment method":"പണമടയ്ക്കൽ രീതി","Cash":"പണം","UPI":"UPI","Card":"കാർഡ്","Bank Transfer":"ബാങ്ക് ട്രാൻസ്ഫർ","Other":"മറ്റുള്ളവ","Quantity":"അളവ്","Price":"വില","Subtotal":"ഉപമൊത്തം","Tax":"നികുതി","Discount":"കിഴിവ്","Grand Total":"ആകെ തുക","Pay":"അടയ്ക്കുക","Create Bill":"ബിൽ സൃഷ്ടിക്കുക","Print":"പ്രിന്റ്","Download":"ഡൗൺലോഡ്","Reports":"റിപ്പോർട്ടുകൾ","Purchases":"വാങ്ങലുകൾ","Expenses":"ചെലവുകൾ","Customer Dues":"ഉപഭോക്തൃ കുടിശ്ശിക","Bill History":"ബിൽ ചരിത്രം","Cash Closing":"ക്യാഷ് ക്ലോസിംഗ്","Staff":"ജീവനക്കാർ","Admin Dashboard":"അഡ്മിൻ ഡാഷ്ബോർഡ്","Activity History":"പ്രവർത്തന ചരിത്രം","Security Center":"സുരക്ഷാ കേന്ദ്രം","Add Product":"ഉൽപ്പന്നം ചേർക്കുക","Add Customer":"ഉപഭോക്താവിനെ ചേർക്കുക","Add Staff":"ജീവനക്കാരനെ ചേർക്കുക","Select":"തിരഞ്ഞെടുക്കുക","Select date":"തീയതി തിരഞ്ഞെടുക്കുക","From date":"ആരംഭ തീയതി","To date":"അവസാന തീയതി","No records found.":"രേഖകളൊന്നും കണ്ടെത്തിയില്ല.","Something went wrong.":"എന്തോ പിശക് സംഭവിച്ചു.","Try again":"വീണ്ടും ശ്രമിക്കുക","Success":"വിജയം","Error":"പിശക്","Required":"നിർബന്ധം","Optional":"ഐച്ഛികം","Are you sure?":"നിങ്ങൾക്ക് ഉറപ്പാണോ?","Logout":"ലോഗ് ഔട്ട്","Log in":"ലോഗിൻ","Sign in":"സൈൻ ഇൻ","Enter password":"പാസ്‌വേഡ് നൽകുക","Recent bills":"സമീപകാല ബില്ലുകൾ","Inventory items":"സ്റ്റോക്ക് ഇനങ്ങൾ","Sales shown":"കാണിച്ച വിൽപ്പന","Search product or SKU":"ഉൽപ്പന്നം അല്ലെങ്കിൽ SKU തിരയുക","Send this bill/receipt on WhatsApp":"ഈ ബിൽ/രസീത് WhatsApp-ൽ അയയ്ക്കുക"
  },
  tcy: {}, // Tulu is selectable; untranslated labels remain in English until native-reviewed translations are added.
};

for (const [language, entries] of Object.entries(CORE_TRANSLATIONS)) {
  catalogs[language] = { ...entries, ...(catalogs[language] || {}) };
}

export default function LanguageTranslator() {
  const [selectedLanguage, setSelectedLanguage] = useState("en");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("siva-erp-language");
      const initial = saved && APP_LANGUAGES.some(item => item.code === saved) ? saved : document.documentElement.lang.split("-")[0];
      if (APP_LANGUAGES.some(item => item.code === initial)) setSelectedLanguage(initial);
      document.documentElement.lang = initial;
      document.documentElement.dir = ["ur", "sd"].includes(initial) ? "rtl" : "ltr";
    } catch { /* Keep the document default if storage is unavailable. */ }
    const supported = new Set(["en", ...Object.keys(catalogs)]);
    const originals = new WeakMap<Text, { source: string; translated: string }>();
    const originalAttributes = new WeakMap<Element, Map<string, { source: string; translated: string }>>();
    const translateText = (node: Text, language: string) => {
      const previous = originals.get(node);
      const source = previous && node.data === previous.translated ? previous.source : node.data;
      const translated = catalogs[language]?.[source];
      if (translated) {
        originals.set(node, { source, translated });
        if (node.data !== translated) node.data = translated;
      } else if (previous && node.data === previous.translated) {
        originals.set(node, { source, translated: source });
        if (node.data !== source) node.data = source;
      }
    };
    const translateElement = (element: Element, language: string) => {
      if (element.closest("[data-no-translate]")) return;
      for (const attr of ["placeholder", "title", "aria-label"]) {
        const prior = originalAttributes.get(element)?.get(attr);
        const current = element.getAttribute(attr);
        const source = prior && current === prior.translated ? prior.source : current;
        if (!source) continue;
        const translated = catalogs[language]?.[attr + ":" + source] ?? catalogs[language]?.[source];
        if (translated && translated !== current) {
          const map = originalAttributes.get(element) ?? new Map();
          map.set(attr, { source, translated });
          originalAttributes.set(element, map);
          element.setAttribute(attr, translated);
        } else if (!translated && prior && current === prior.translated) {
          element.setAttribute(attr, prior.source);
          originalAttributes.get(element)?.delete(attr);
        }
      }
    };
    const apply = () => {
      const language = document.documentElement.lang.split("-")[0];
      if (!supported.has(language) || language === "en") {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
          const previous = originals.get(node as Text);
          if (previous && (node as Text).data === previous.translated) (node as Text).data = previous.source;
        }
        document.querySelectorAll("body *").forEach(el => {
          const map = originalAttributes.get(el);
          if (map) for (const [attr, previous] of map) {
            if (el.getAttribute(attr) === previous.translated) el.setAttribute(attr, previous.source);
          }
        });
        document.documentElement.dataset.appLanguage = language;
        return;
      }
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) translateText(node as Text, language);
      document.querySelectorAll("body *").forEach(el => translateElement(el, language));
      document.documentElement.dataset.appLanguage = language;
    };
    apply();
    const observer = new MutationObserver(() => apply());
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    document.documentElement.lang = selectedLanguage;
    document.documentElement.dir = ["ur", "sd"].includes(selectedLanguage) ? "rtl" : "ltr";
    try { localStorage.setItem("siva-erp-language", selectedLanguage); } catch { /* Language still applies for this page view. */ }
  }, [selectedLanguage]);
  return (
    <label className="global-language-switch" aria-label="Change application language">
      <span>{catalogs[selectedLanguage]?.Language || "Language"}</span>
      <select value={selectedLanguage} onChange={event => setSelectedLanguage(event.target.value)}>
        {APP_LANGUAGES.map(item => <option key={item.code} value={item.code}>{item.native} · {item.name}</option>)}
      </select>
    </label>
  );
}
